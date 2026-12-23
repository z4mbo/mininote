import { storage } from '../core/db'
import type { Note } from '../core/model'
import { dirname, extension, join, title } from '../core/paths'
import { message, type Notebook } from '../core/store'

const KEY = 'mini:late'

// [vault, note, bases, copy]. The bases are the versions that these words may
// have been written on: the one the database had confirmed, null for a new
// note, and any that was still on its way. The copy is the id of the note that
// keeps the words apart if theirs has changed, so that it is made once. Older
// records have only the time of one base, or end after the note.
interface Late {
  raw: string
  vault: string
  note: Note
  base?: (Base | null)[] | number | null
  copy: string
}
type Base = ReturnType<typeof outline>

// Two edits can share a millisecond, so a version is also known by its text.
function mark(text: string) {
  let hash = 2166136261
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619)
  return text.length + ':' + (hash >>> 0).toString(36)
}
const outline = ({ text, path, modified, trashed, favorite, cover, coverY }: Note) => ({
  text: mark(text),
  path,
  modified,
  trashed,
  favorite,
  cover,
  coverY,
})

// Every record keeps its own spelling, so that one is only ever dropped by
// exactly what it says. Those of other tabs and vaults stay as they are.
function records(): string[] {
  try {
    const all = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(all) ? all.map((record) => JSON.stringify(record)) : []
  } catch {
    return []
  }
}
const pack = (list: string[]) => '[' + list.join() + ']'
function read(raw: string): Late[] {
  const record = JSON.parse(raw)
  if (!Array.isArray(record)) return []
  const [vault, note, base, copy] = record
  if (
    typeof note?.id !== 'string' ||
    typeof note.path !== 'string' ||
    typeof note.text !== 'string' ||
    typeof note.modified !== 'number'
  )
    return []
  return [{ raw, vault, note, base, copy: copy ?? note.id + '-' + note.modified }]
}
// What to make of late words beside the note as it is saved now.
function compare({ note, base }: Late, saved: Note) {
  const now = outline(saved)
  let bases: (Base | null)[] = [null]
  if (Array.isArray(base)) bases = base
  else if (base === undefined ? saved.modified < note.modified : saved.modified === base)
    bases = [{ ...now, trashed: note.trashed && saved.trashed }]
  // The version most like the saved one is the one that was written on.
  const alike = (b: Base) => Object.entries(now).filter(([k, v]) => b[k as keyof Base] === v).length
  const [from] = bases.filter((b) => !!b).sort((a, b) => alike(b) - alike(a))
  const text = mark(note.text)
  const mine = bases.some((b) => b?.text !== text)
  const theirs = !bases.some((b) => b?.text === now.text)
  // Thrown away by somebody else, not in a version this page knew.
  const binned =
    !!saved.trashed && !note.trashed && !bases.some((b) => b?.trashed === saved.trashed)
  const differs = saved.text !== note.text && mine
  return { from, mine, theirs, binned, split: differs && (theirs || binned), write: differs }
}

/** Words that the database may not have taken before the page closed wait in
 * localStorage. A record goes only once the database holds what it says. */
export function lateWords(book: Notebook) {
  // The records this page answers for, and the note that has their words.
  const held = new Map<string, { vault: string; into: string }>()
  const find = (id: string) => book.state().notes.find((n) => n.id === id)

  function forget(list: string[]) {
    try {
      localStorage.setItem(KEY, pack(records().filter((raw) => !list.includes(raw))))
      for (const raw of list) held.delete(raw)
    } catch {
      // They stay held, and the next save tries again.
    }
  }

  // Runs whenever the notebook changes, and is nothing while nothing is held.
  function release() {
    if (!held.size) return
    const { id } = book.state().vault
    const mine = [...held].filter(([, { vault }]) => vault === id).map(([raw]) => raw)
    if (mine.length && !book.unsaved().length) forget(mine)
  }

  function hold() {
    const { vault, active } = book.state()
    const taken = new Map<string, number>()
    for (const [raw, { into }] of held) taken.set(into, (taken.get(into) ?? 0) + raw.length)
    // When there is no room for every note, those that give some back go first,
    // then the open one, and then as many of the others as possible.
    const own = book
      .unsaved()
      .map((n) => {
        const raw = JSON.stringify([
          vault.id,
          { ...n, disk: undefined },
          book.savedVersions(n.id).map((base) => (base ? outline(base) : null)),
          crypto.randomUUID(),
        ])
        const growth = raw.length - (taken.get(n.id) ?? 0)
        return { id: n.id, raw, order: growth < 0 ? -2 : n.id === active ? -1 : growth }
      })
      .sort((a, b) => a.order - b.order)
    if (!own.length) return
    const older = (part?: typeof own) => {
      const ids = part && new Set(part.map((n) => n.id))
      return [...held]
        .filter(([, h]) => h.vault === vault.id && (!ids || ids.has(h.into)))
        .map(([raw]) => raw)
    }
    let list = records()
    // The shortest list that was refused.
    let refused = Infinity
    // An older record is replaced in the same write as its newer one, or stays.
    function put(part: typeof own, replaced: string[]) {
      const gone = new Set(replaced)
      const next = [...list.filter((raw) => !gone.has(raw)), ...part.map((n) => n.raw)]
      const text = pack(next)
      if (text.length < refused)
        try {
          localStorage.setItem(KEY, text)
          list = next
          for (const raw of gone) held.delete(raw)
          for (const n of part) held.set(n.raw, { vault: vault.id, into: n.id })
          return
        } catch {
          refused = text.length
        }
      if (part.length < 2) return
      const middle = part.length >> 1
      for (const half of [part.slice(0, middle), part.slice(middle)]) put(half, older(half))
    }
    put(own, older())
  }

  async function recover() {
    const { id } = book.state().vault
    const found = records()
      .flatMap(read)
      .filter((late) => late.vault === id && !held.has(late.raw))
    if (!found.length) return
    // What is about to be written over goes to the history first. Nothing
    // below this loop waits, so nobody can write in between.
    const past = new Map<Late, string>()
    const done = new Set<Late>()
    for (const late of found) {
      const saved = find(late.note.id)
      if (!saved || find(late.copy)) continue
      const { write, split } = compare(late, saved)
      try {
        if (write && !split) {
          await storage.checkpoint(saved, true)
          past.set(late, saved.text)
        } else if (split && (late.base === undefined || late.note.trashed)) {
          // Another tab wrote after these words. They stay in the history.
          await storage.checkpoint({ ...saved, text: late.note.text }, true)
          forget([late.raw])
          done.add(late)
        }
      } catch {
        // Without a history, both versions stay as notes.
      }
    }
    if (book.state().vault.id !== id) return

    const kept = new Map<Late, string>()
    // One record that can't be used never stands in the way of the others.
    function each(list: Late[], use: (late: Late) => void) {
      for (const late of list)
        try {
          use(late)
        } catch (e) {
          book.warn(message(e))
        }
    }
    const later: Late[] = []
    const written: { late: Late; mine: boolean; path?: string }[] = []
    each(
      // Another call may have read some of them in the meantime.
      found.filter((late) => !done.has(late) && !held.has(late.raw)),
      (late) => {
        const { note } = late
        const saved = find(note.id)
        if (!saved || find(late.copy)) {
          later.push(late)
          return
        }
        const { from, mine, theirs, binned, split, write } = compare(late, saved)
        if (split || (write && past.get(late) !== saved.text)) {
          later.push(late)
          return
        }
        if (saved.trashed && !note.trashed && !binned) book.restore(saved, false)
        if (write) {
          book.edit(note.id, note.text, true)
          // An edit that was turned away has said why.
          if (find(note.id)!.text !== note.text) return
        }
        book.addReviews(note.id, note.reviews)
        // Only what changed here is written, beside what changed elsewhere.
        if (from && !binned) {
          const { path } = find(note.id)!
          if (!!note.favorite !== !!from.favorite && !!note.favorite !== !!saved.favorite)
            book.favorite(find(note.id)!)
          const art = note.cover !== from.cover || note.coverY !== from.coverY
          if (art && (note.cover !== saved.cover || note.coverY !== saved.coverY))
            book.cover(find(note.id)!, note.cover, note.coverY)
          if (note.trashed && !from.trashed && !saved.trashed && !theirs) book.trash(find(note.id)!)
          const named = note.path !== from.path && saved.path === from.path
          written.push({ late, mine, path: named ? path : undefined })
        }
        kept.set(late, note.id)
      },
    )
    // Names come after every text, and in two rounds, as one note may wait for
    // the name another gives up.
    for (const { late, path } of [...written, ...written]) {
      const { note } = late
      const now = find(note.id)!
      // Another record may have named it first.
      if (now.path !== path || path === note.path) continue
      try {
        book.rename(now, title(note.path), dirname(note.path))
      } catch {
        // The name was taken in the meantime. The note keeps its own.
      }
    }
    for (const { late, mine } of written) {
      if (!mine) continue
      // A new name rewrites links. These words had theirs rewritten already.
      book.edit(late.note.id, late.note.text, true)
      if (find(late.note.id)!.text !== late.note.text) kept.delete(late)
    }
    each(later, (late) => {
      const { note, copy } = late
      const isNew = late.base === null || (Array.isArray(late.base) && late.base.includes(null))
      const saved = find(note.id)
      if (find(copy)) kept.set(late, copy)
      else if (saved?.text === note.text) {
        book.addReviews(note.id, note.reviews)
        kept.set(late, note.id)
      } else if (saved) {
        const name = title(note.path)
        const path = join(
          dirname(note.path),
          name.slice(0, 120) + ' (local copy)' + extension(note.path),
        )
        book.addNotes([{ ...note, id: copy, path, disk: undefined }], { open: false })
        kept.set(late, copy)
        book.warn('Your last edits to “' + name + '” are in a separate local copy.')
      } else {
        // A note thrown away here and then deleted elsewhere is gone.
        if (!note.trashed || isNew) book.addNotes([{ ...note, disk: undefined }], { open: false })
        kept.set(late, note.id)
      }
    })
    for (const [late, into] of kept) held.set(late.raw, { vault: id, into })
    release()
  }

  return { hold, recover, release }
}
