import { localTags } from './links'
import type { Note } from './model'
import { dirname, isTex, keyForPath, title } from './paths'
import { proseMask } from './markdown'

export type NoteQuery = {
  words: string[]
  tags: string[]
  folders: string[]
  kind?: 'md' | 'tex'
  favorite: boolean
  today: boolean
  todo: boolean
}

export function parseQuery(text: string): NoteQuery {
  const q: NoteQuery = {
    words: [],
    folders: [],
    tags: [],
    favorite: false,
    today: false,
    todo: false,
  }
  // Accept incomplete quotes while the user is still typing. Quoted #tags are literal text.
  for (const [piece] of text.slice(0, 512).matchAll(/(?:[^\s"]+|"[^"]*"?)+/g)) {
    const term = keyForPath(piece.replaceAll('"', '').trim())
    if (!term) continue
    const literal = piece.startsWith('"')
    const kind = /^(?:ext|type):(tex|md)$/.exec(term)
    if (!literal && term.startsWith('in:') && term.length > 3)
      q.folders.push(term.slice(3).replace(/^\/|\/$/g, ''))
    else if (!literal && /^#[\p{L}\d_/-]+$/u.test(term)) q.tags.push(term.slice(1))
    else if (!literal && kind) q.kind = kind[1] as 'tex' | 'md'
    else if (!literal && /^is:(?:favorite|starred)$/.test(term)) q.favorite = true
    else if (!literal && term === 'is:today') q.today = true
    else if (!literal && term === 'has:todo') q.todo = true
    else q.words.push(term)
  }
  return q
}

// Notes are immutable between edits. Compute expensive content indexes lazily,
// let the garbage collector drop entries on edit, deletion or vault switch.
const cached = new WeakMap<Note, { body?: string; tags?: string[]; todo?: boolean }>()
function entry(n: Note) {
  let index = cached.get(n)
  if (!index) {
    index = {}
    cached.set(n, index)
  }
  return index
}
export function tagsOf(n: Note) {
  return (entry(n).tags ??=
    !isTex(n.path) && n.text.includes('#') ? localTags(n.text).map(keyForPath) : [])
}
function hasTodo(n: Note) {
  return (entry(n).todo ??=
    !isTex(n.path) && /^\s*(?:[-*+]|\d+[.)])\s+\[ \]\s+/m.test(proseMask(n.text)))
}
function summary(text: string, offset: number) {
  // Prefer one surrounding line over fragments of several unrelated tasks.
  const at = Math.max(0, offset)
  const start = Math.max(0, text.lastIndexOf('\n', at) + 1)
  const from = Math.max(start, at - 26)
  const newline = text.indexOf('\n', at)
  const to = Math.min(newline === -1 ? text.length : newline, from + 115)
  // Start at a whole word.
  const raw = text.slice(from, to).replace(from > start ? /^\S{0,20}\s+/ : '', '')
  const fragment = raw
    .replace(/^\s*(?:#{1,6}\s+|[-*+]\s+(?:\[[xX ]\]\s+)?|>\s?)/, '')
    .replace(/\[\[([^\[\]\n|]+)(?:\|([^\]\n]+))?\]\]/g, (_, name, alias) => alias || name)
    .replace(/[\t ]+/g, ' ')
    .replace(/\*\*/g, '')
    .trim()
  return (from > start ? '…' : '') + fragment + (to < text.length && to !== newline ? '…' : '')
}

export function searchNotes(notes: Note[], query: string | NoteQuery, limit = 60) {
  const q = typeof query === 'string' ? parseQuery(query) : query
  const today = new Date()
  const day = today.setHours(0, 0, 0, 0)
  const tomorrow = today.setDate(today.getDate() + 1)
  const matches: { note: Note; score: number; offset: number }[] = []
  const phrase = q.words.join(' ')
  for (const note of notes) {
    if (
      note.trashed ||
      (q.favorite && !note.favorite) ||
      (q.today && (note.modified < day || note.modified >= tomorrow)) ||
      (q.kind && (q.kind === 'tex') !== isTex(note.path))
    )
      continue
    const path = keyForPath(note.path)
    const folder = dirname(path)
    if (!q.folders.every((f) => (!f ? !folder : folder === f || folder.startsWith(f + '/'))))
      continue
    if (!q.tags.every((t) => tagsOf(note).some((tag) => tag === t || tag.startsWith(t + '/'))))
      continue
    if (q.todo && !hasTodo(note)) continue
    const name = title(path)
    let score = phrase && name === phrase ? 48 : 0
    let offset = -1
    let matched = true
    for (const word of q.words) {
      if (name.startsWith(word)) score += 12
      else if (name.includes(word)) score += 9
      else if (path.includes(word)) score += 5
      else {
        const body = (entry(note).body ??= keyForPath(note.text))
        const found = body.indexOf(word)
        if (found < 0) {
          matched = false
          break
        }
        if (offset < 0) offset = found
        score += 2
      }
    }
    if (matched) matches.push({ note, score, offset })
  }
  matches.sort(
    (a, b) =>
      b.score - a.score ||
      b.note.modified - a.note.modified ||
      a.note.path.localeCompare(b.note.path),
  )
  return matches.slice(0, limit).map(({ note, score, offset }) => ({
    note,
    score,
    excerpt: summary(note.text, offset),
    bodyMatch: offset >= 0,
  }))
}

export function organize(notes: Note[], extra: string[]) {
  type Group = { folders: string[]; files: Note[]; count: number }
  const groups = new Map<string, Group>()
  const ensure = (path: string): Group => {
    const current = groups.get(path)
    if (current) return current
    const group: Group = { folders: [], files: [], count: 0 }
    groups.set(path, group)
    if (path) ensure(dirname(path)).folders.push(path)
    return group
  }
  ensure('')
  for (const path of extra) ensure(path)
  for (const n of notes) {
    if (n.trashed) continue
    let path = dirname(n.path)
    ensure(path).files.push(n)
    while (path) {
      ensure(path).count++
      path = dirname(path)
    }
    ensure('').count++
  }
  const names = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })
  for (const group of groups.values()) {
    group.folders.sort(names.compare)
    group.files.sort(
      (a, b) => names.compare(title(a.path), title(b.path)) || names.compare(a.path, b.path),
    )
  }
  return groups
}
