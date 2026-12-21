import type { FileRecord, Note } from './model'
import { dirty, noteFromFile } from './model'
import { availablePath, dirname, extension, keyForPath, title } from './paths'

/** Three-way merge against the last successful disk save. A changed file always wins
 * its original name. Unsaved work survives under a new name, even after a crash. */
export function reconcile(notes: Note[], files: FileRecord[], skipped = 0) {
  const incoming = new Map(files.map((f) => [keyForPath(f.path), f]))
  if (incoming.size !== files.length)
    throw new Error(
      'Some filenames differ only in case or Unicode spelling. Give them distinct names before opening this vault.',
    )
  const taken = [...notes.filter((n) => !n.trashed), ...files].map((n) => n.path)
  const result: Note[] = []
  let conflicts = 0
  function retainCopy(n: Note) {
    if (n.trashed) return
    const path = availablePath(
      dirname(n.path),
      title(n.path).slice(0, 125) + ' (local copy)',
      taken,
      extension(n.path),
    )
    taken.push(path)
    conflicts++
    result.push({ ...n, path, disk: undefined })
  }
  for (const n of notes) {
    const base = n.disk
    const file = incoming.get(keyForPath(base?.path ?? n.path))
    if (!base && n.trashed) {
      result.push(n)
      continue
    }
    if (!file) {
      if (!base || skipped) result.push(n)
      else if (dirty(n) && !n.trashed) retainCopy(n)
      else result.push({ ...n, trashed: n.trashed || Date.now(), disk: undefined })
      continue
    }
    incoming.delete(keyForPath(file.path))
    if (!n.trashed && file.path === n.path && file.text === n.text) {
      result.push({ ...n, disk: { path: file.path, text: file.text } })
    } else if (base?.text === file.text && base.path === file.path) {
      result.push(n)
    } else if (!dirty(n)) {
      result.push({ ...n, ...file, disk: { path: file.path, text: file.text } })
    } else {
      if (n.trashed) result.push({ ...n, disk: undefined })
      else retainCopy(n)
      result.push(noteFromFile(file))
    }
  }
  for (const file of incoming.values()) result.push(noteFromFile(file))
  // A move may collide with a file independently created at the destination.
  for (const [i, n] of result.entries()) {
    if (n.trashed || !dirty(n)) continue
    if (
      result.some(
        (other) =>
          other !== n &&
          !other.trashed &&
          !dirty(other) &&
          keyForPath(other.path) === keyForPath(n.path),
      )
    ) {
      const path = availablePath(
        dirname(n.path),
        title(n.path).slice(0, 125) + ' (local copy)',
        taken,
        extension(n.path),
      )
      result[i] = { ...n, path }
      taken.push(path)
      conflicts++
    }
  }
  return { notes: result, conflicts }
}
