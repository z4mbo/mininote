import { storage } from '../core/db'
import type { Note } from '../core/model'
import { dirname, extension, join, title } from '../core/paths'
import { message, type Notebook } from '../core/store'

const KEY = 'mini:late'

// [vault, note, base, copy]. The base is when the saved note these words were
// written on was modified, or null for a new note. The copy is the id of the
// note that keeps them apart if that one has changed, so that it is made once.
// Older records end after the note.
interface Late {
  raw: string
  vault: string
  note: Note
  base?: number | null
  copy: string
}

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
// Whether these words were written on the note as it is saved now.
function follows({ note, base }: Late, saved: Note) {
  if (base === undefined) return saved.modified < note.modified
  return saved.modified === base && (!saved.trashed || !!note.trashed)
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
    // When there is no room for every note, the open one goes first and then
    // as many of the others as possible.
    const own = book
      .unsaved()
      .map((n) => ({
        id: n.id,
        order: n.id === active ? -1 : n.text.length,
        raw: JSON.stringify([
          vault.id,
          { ...n, disk: undefined },
          book.savedModified(n.id) ?? null,
          crypto.randomUUID(),
        ]),
      }))
      .sort((a, b) => a.order - b.order)
    if (!own.length) return
    const older = (part?: typeof own) => {
      const ids = part && new Set(part.map((n) => n.id))
      return [...held]
        .filter(([, h]) => h.vault === vault.id && (!ids || ids.has(h.into)))
        .map(([raw]) => raw)
    }
    let list = records()
    let room = Infinity
    // An older record is replaced in the same write as its newer one, or stays.
    function put(part: typeof own, replaced: string[]) {
      const gone = new Set(replaced)
      const next = [...list.filter((raw) => !gone.has(raw)), ...part.map((n) => n.raw)]
      const text = pack(next)
      const growth = text.length - pack(list).length
      if (growth < room)
        try {
          localStorage.setItem(KEY, text)
          list = next
          for (const raw of gone) held.delete(raw)
          for (const n of part) held.set(n.raw, { vault: vault.id, into: n.id })
          return
        } catch {
          room = growth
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
      .filter((late) => late.vault === id)
    if (!found.length) return
    // What is about to be written over goes to the history first. Nothing
    // below this loop waits, so nobody can write in between.
    const past = new Map<Late, string>()
    const done = new Set<Late>()
    for (const late of found) {
      const saved = find(late.note.id)
      if (!saved || saved.text === late.note.text) continue
      try {
        if (follows(late, saved)) {
          await storage.checkpoint(saved, true)
          past.set(late, saved.text)
        } else if (late.base === undefined || late.note.trashed) {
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
    each(
      found.filter((late) => !done.has(late)),
      (late) => {
        const { note } = late
        const saved = find(note.id)
        if (
          !saved ||
          !follows(late, saved) ||
          (saved.text !== note.text && past.get(late) !== saved.text)
        ) {
          later.push(late)
          return
        }
        book.edit(note.id, note.text, true)
        // An edit that was turned away has said why.
        if (find(note.id)!.text !== note.text) return
        if (!!saved.favorite !== !!note.favorite) book.favorite(find(note.id)!)
        if (saved.cover !== note.cover || saved.coverY !== note.coverY)
          book.cover(find(note.id)!, note.cover, note.coverY)
        kept.set(late, note.id)
      },
    )
    // Names come after every text, and in two rounds, as one note may wait for
    // the name another gives up.
    const written = [...kept.keys()]
    for (const { note } of [...written, ...written]) {
      const now = find(note.id)!
      if (now.trashed || now.path === note.path) continue
      try {
        book.rename(now, title(note.path), dirname(note.path))
      } catch {
        // The name was taken in the meantime. The note keeps its own.
      }
    }
    each(written, ({ note }) => {
      // A new name rewrites links. These words had theirs rewritten already.
      book.edit(note.id, note.text, true)
      const now = find(note.id)!
      if (note.trashed && !now.trashed) book.trash(now)
    })
    each(later, (late) => {
      const { note, base, copy } = late
      const saved = find(note.id)
      if (find(copy)) kept.set(late, copy)
      else if (saved?.text === note.text) kept.set(late, note.id)
      else if (saved) {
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
        if (!note.trashed || base === null)
          book.addNotes([{ ...note, disk: undefined }], { open: false })
        kept.set(late, note.id)
      }
    })
    for (const [late, into] of kept) held.set(late.raw, { vault: id, into })
    release()
  }

  return { hold, recover, release }
}
