export const MAX_NOTE_BYTES = 2 * 1024 * 1024
export const MAX_VAULT_BYTES = 64 * 1024 * 1024
export const MAX_FILES = 4000

export function dirname(path: string) {
  return path.slice(0, Math.max(0, path.lastIndexOf('/')))
}
export function basename(path: string) {
  return path.slice(path.lastIndexOf('/') + 1)
}
export function isTex(path: string) {
  return /\.tex$/i.test(path)
}
export function extension(path: string) {
  return isTex(path) ? '.tex' : '.md'
}
export function title(path: string) {
  return basename(path).replace(/\.(?:md|tex)$/i, '')
}
export function inFolder(folder: string, file: string) {
  return !folder || file.startsWith(folder + '/')
}
export function join(folder: string, name: string) {
  return folder ? folder + '/' + name : name
}
export function keyForPath(path: string) {
  return path.normalize('NFC').toLowerCase()
}

export function validPart(part: string) {
  return (
    !!part &&
    part.length <= 160 &&
    part === part.trim() &&
    !part.startsWith('.') &&
    !part.endsWith('.') &&
    !/[<>:"/\\|?*\x00-\x1f]/.test(part) &&
    !/^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i.test(part)
  )
}
export function validatePath(path: string, folder = false) {
  if (
    !path ||
    path.length > 720 ||
    path.split('/').length > 24 ||
    !path.split('/').every(validPart) ||
    (!folder && !/^.+\.(?:md|tex)$/i.test(basename(path)))
  ) {
    throw new Error(
      'Use a shorter name without slashes, dots at the start, or special file characters.',
    )
  }
  return path
}

export function availablePath(
  folder: string,
  name: string,
  paths: Iterable<string>,
  suffix = extension(name),
) {
  const taken = new Set(Array.from(paths, keyForPath))
  const clean =
    name
      .trim()
      .replace(/\.(?:md|tex)$/i, '')
      .trim() || 'Untitled'
  const make = (n: number) => join(folder, clean + (n > 1 ? ' ' + n : '') + suffix)
  let n = 1
  while (taken.has(keyForPath(make(n)))) n++
  return validatePath(make(n))
}

export function cleanTitle(value: string) {
  return (
    value
      .replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ')
      .replace(/^\.+|\.+$/g, '')
      .trim()
      .slice(0, 132) || 'Untitled'
  )
}

export function foldersOf(paths: string[]) {
  const folders = new Set<string>()
  for (const path of paths) {
    let directory = dirname(path)
    while (directory) {
      folders.add(directory)
      directory = dirname(directory)
    }
  }
  return [...folders].sort((a, b) => a.localeCompare(b))
}

export function assertText(text: string) {
  if (text.includes('\0')) throw new Error('This file contains binary data.')
  if (new TextEncoder().encode(text).byteLength > MAX_NOTE_BYTES)
    throw new Error('This note is larger than 2 MB. Split it into smaller notes to save it.')
}
