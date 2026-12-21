import type { Notebook } from './store'
import { desktop } from './disk'
import { makeNote, type Note } from './model'
import {
  assertText,
  cleanTitle,
  isTex,
  MAX_NOTE_BYTES,
  MAX_FILES,
  MAX_VAULT_BYTES,
  validatePath,
} from './paths'

export async function save(name: string, bytes: Uint8Array, mime: string) {
  if (desktop) {
    const { invoke } = await import('@tauri-apps/api/core')
    return invoke<boolean>('export_file', bytes, {
      headers: { 'x-export-name': encodeURIComponent(name) },
    })
  }
  const link = document.createElement('a')
  link.download = name
  link.href = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: mime }))
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
  return true
}
export function exportNote(n: Note) {
  return save(
    n.path.slice(n.path.lastIndexOf('/') + 1),
    new TextEncoder().encode(n.text),
    isTex(n.path) ? 'application/x-tex' : 'text/markdown',
  )
}
export async function exportVault(book: Notebook) {
  const { makeArchive } = await import('./backup')
  const name = cleanTitle(book.state().vault.name)
  return save(name + '.zip', await makeArchive(book), 'application/zip')
}
export async function importMarkdown(files: File[]) {
  const notes: Note[] = []
  let bytes = 0
  for (const file of files) {
    if (!/\.(md|tex)$/i.test(file.name)) continue
    validatePath(file.name)
    bytes += file.size
    if (file.size > MAX_NOTE_BYTES || notes.length >= MAX_FILES || bytes > MAX_VAULT_BYTES)
      throw new Error('Choose a smaller set of notes, up to 2 MB per file and 64 MB total.')
    const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(
      await file.arrayBuffer(),
    )
    assertText(text)
    notes.push(makeNote(file.name, text))
  }
  if (!notes.length) throw new Error('Choose Markdown (.md) or LaTeX (.tex) files.')
  return notes
}
