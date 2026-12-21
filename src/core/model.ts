import type { RecordBook } from '../study/decks'
export interface FileRecord {
  path: string
  text: string
  modified: number
}
export interface Note extends FileRecord {
  id: string
  favorite?: boolean
  reviews?: RecordBook
  trashed?: number
  cover?: string
  coverY?: number
  // Last acknowledged disk content. Never overwrite a file that has changed since this snapshot.
  disk?: { path: string; text: string }
}
export interface Daily {
  folder: string
  template: string
  cover: boolean
}
export interface Vault {
  id: string
  name: string
  kind: 'browser' | 'folder' | 'desktop'
  folders: string[]
  assets?: string[]
  handle?: FileSystemDirectoryHandle
  nativePath?: string
  selected?: string
  defaultFolder?: string
  daily?: Daily
  updateLinks?: boolean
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
  writeImage?: (bytes: ArrayBuffer) => Promise<string>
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
export const linkPattern = /\[\[([^\[\]\n|]+?)(?:\|([^\]\n]+))?\]\]/g
export function wordsIn(text: string) {
  return text.match(/[\p{L}\p{N}]+(?:['’_-][\p{L}\p{N}]+)*/gu)?.length ?? 0
}
