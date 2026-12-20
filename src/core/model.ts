import { basename, keyForPath, title } from './paths'

export interface FileRecord {
  path: string
  text: string
  modified: number
}
export interface Note extends FileRecord {
  id: string
  favorite?: boolean
  trashed?: number
  cover?: string
  coverY?: number
  // Last acknowledged disk content. Never overwrite a file that has changed since this snapshot.
  disk?: { path: string; text: string }
}
export interface Vault {
  id: string
  name: string
  kind: 'browser' | 'folder' | 'desktop'
  folders: string[]
  handle?: FileSystemDirectoryHandle
  nativePath?: string
  selected?: string
  defaultFolder?: string
  connection?: { id: string; origin: string; mode: 'cloud' | 'self' }
}
export type Snapshot = {
  notes: Note[]
  vault: Vault
  vaults: Vault[]
  active: string | null
  rev: number
  busy: boolean
  error?: string
  warning?: string
  isDetached?: boolean
}
export interface Version {
  id: string
  note: string
  text: string
  time: number
  path: string
}
export type ReadingFont = 'sans' | 'serif' | 'mono'
export type ColorScheme = 'light' | 'dark' | 'system'

export interface Disk {
  scan: () => Promise<{ files: FileRecord[]; skipped: number; images?: string[] }>
  image?: (path: string) => Promise<Blob>
  write: (path: string, text: string, expected: string | null) => Promise<void>
  trash: (path: string, expected: string) => Promise<void>
  mkdir: (path: string) => Promise<void>
}

export function makeNote(path: string, text = '', options: Partial<Note> = {}): Note {
  return { id: crypto.randomUUID(), path, text, modified: Date.now(), ...options }
}
export function noteFromFile(file: FileRecord): Note {
  return makeNote(file.path, file.text, {
    modified: file.modified,
    disk: { path: file.path, text: file.text },
  })
}
export function dirty(n: Note) {
  return n.trashed ? !!n.disk : !n.disk || n.path !== n.disk.path || n.text !== n.disk.text
}
export function resolveNote(notes: Note[], value: string) {
  const key = keyForPath(value.trim().replace(/\.md$/i, ''))
  const live = notes.filter((n) => !n.trashed)
  const exact = live.find((n) => keyForPath(n.path.replace(/\.md$/i, '')) === key)
  if (exact) return exact
  const hits = live.filter((n) => keyForPath(title(n.path)) === key)
  return hits.length === 1 ? hits[0] : undefined
}

export const linkPattern = /\[\[([^\[\]\n|]+?)(?:\|([^\]\n]+))?\]\]/g
export function linksIn(text: string) {
  return [...text.matchAll(linkPattern)].map((m) => m[1].trim())
}
export function wordsIn(text: string) {
  return text.match(/[\p{L}\p{N}]+(?:['’_-][\p{L}\p{N}]+)*/gu)?.length ?? 0
}
export function searchNotes(notes: Note[], query: string) {
  const terms = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean)
  const matches: { note: Note; score: number; excerpt: string }[] = []
  for (const note of notes) {
    if (note.trashed) continue
    const name = basename(note.path).toLocaleLowerCase()
    const path = note.path.toLocaleLowerCase()
    const body = note.text.toLocaleLowerCase()
    if (!terms.every((t) => path.includes(t) || body.includes(t))) continue
    const score = terms.reduce(
      (s, t) => s + (name.startsWith(t) ? 4 : name.includes(t) ? 3 : path.includes(t) ? 2 : 1),
      0,
    )
    const offset = Math.max(0, body.indexOf(terms[0]) - 30)
    matches.push({
      note,
      score,
      excerpt:
        (offset ? '…' : '') + note.text.slice(offset, offset + 120).replace(/[\n#*_>]/g, ' '),
    })
  }
  return matches.sort((a, b) => b.score - a.score || b.note.modified - a.note.modified)
}
