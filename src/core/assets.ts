import { proseMask } from './markdown'
import type { Note } from './model'
import { isTex } from './paths'
import { basename, dirname, join, keyForPath, validPart } from './paths'
export const picture = /\.(?:png|jpe?g|webp|gif|avif)$/i
export const pictureLimit = 12 * 1024 * 1024
export function imagePath(paths: string[], value: string, source: string) {
  return imageIndex(paths)(value, source)
}
const indexed = new WeakMap<string[], (value: string, source: string) => string | undefined>()
function imageIndex(paths: string[]) {
  const cached = indexed.get(paths)
  if (cached) return cached
  const exact = new Map<string, string>()
  const short = new Map<string, string | undefined>()
  for (const path of paths) {
    exact.set(keyForPath(path), path)
    const key = keyForPath(basename(path))
    short.set(key, short.has(key) ? undefined : path)
  }
  function resolve(value: string, source: string) {
    let ref = value.trim()
    try {
      ref = decodeURIComponent(ref)
    } catch {
      /* A literal percent in a filename. */
    }
    if (!picture.test(ref) || ref.includes(':') || ref.startsWith('/') || ref.includes('\\')) return
    const path = join(dirname(source), ref).split('/')
    const relative: string[] = []
    for (const part of path) {
      if (part === '..') {
        if (!relative.length) return
        relative.pop()
      } else if (part !== '.' && validPart(part)) relative.push(part)
      else if (part !== '.') return
    }
    return (
      exact.get(keyForPath(relative.join('/'))) ??
      exact.get(keyForPath(ref)) ??
      (ref.includes('/') ? undefined : short.get(keyForPath(ref)))
    )
  }
  indexed.set(paths, resolve)
  return resolve
}
export function linkedImages(paths: string[], notes: Note[]) {
  const used = new Set<string>()
  if (!paths.length) return []
  const resolve = imageIndex(paths)
  const pattern =
    /(?<!\\)!\[\[([^\]\n\0|]+)(?:\|[^\]\n\0]*)?\]\]|(?<!\\)!\[[^\[\]\n\0]*\]\(\s*(?:<([^>\n\0]+)>|([^\s)\0]+))(?:[ \t]+["'][^"'\n\0]*["'])?[ \t]*\)/g
  for (const note of notes) {
    if (note.trashed || isTex(note.path) || !note.text.includes('![')) continue
    for (const match of proseMask(note.text).matchAll(pattern)) {
      const path = resolve(match[1] ?? match[2] ?? match[3], note.path)
      if (path) used.add(path)
    }
  }
  return [...used]
}
export const assetKey = (vault: string, path: string) => 'asset:' + vault + ':' + path
export function imageMime(path: string) {
  const ext = path.split('.').at(-1)?.toLowerCase()
  if (!ext || !picture.test(path)) throw new Error('Unsupported picture format.')
  return 'image/' + (ext === 'jpg' ? 'jpeg' : ext)
}
