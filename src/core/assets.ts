import { relativePath } from './links'
import { proseMask } from './markdown'
import type { Note } from './model'
import { isTex } from './paths'
import { basename, dirname, join, keyForPath, validPart } from './paths'
export const picture = /\.(?:png|jpe?g|webp|gif|avif)$/i
export const pictureLimit = 12 * 1024 * 1024
export function fileIsImage(file: File) {
  return (
    /^image\/(?:png|jpeg|webp|avif|gif)$/i.test(file.type) ||
    ((!file.type || file.type === 'application/octet-stream') && picture.test(file.name))
  )
}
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
export function imageReferences(text: string) {
  const pattern =
    /(?<!\\)!\[\[([^\]\n\0|]+)(?:\|[^\]\n\0]*)?\]\]|(?<!\\)!\[[^\[\]\n\0]*\]\([ \t]*(?:<([^>\n\0]+)>|([^\s)\0]+))(?:[ \t]+["'][^"'\n\0]*["'])?[ \t]*\)/dg
  if (!text.includes('![')) return []
  const refs = []
  for (const match of proseMask(text).matchAll(pattern)) {
    const index = match[1] ? 1 : match[2] ? 2 : 3
    const [from, to] = match.indices![index]!
    refs.push({ value: match[index], wiki: index === 1, from, to })
  }
  return refs
}
export function linkedImages(paths: string[], notes: Note[]) {
  const used = new Set<string>()
  if (!paths.length) return []
  const resolve = imageIndex(paths)
  for (const note of notes) {
    if (note.trashed || isTex(note.path)) continue
    for (const ref of imageReferences(note.text)) {
      const path = resolve(ref.value, note.path)
      if (path) used.add(path)
    }
  }
  return [...used]
}
export const managedPath = (hash: string) => 'Attachments/mn-' + hash + '.webp'
export const managedHash = (path: string) =>
  /^Attachments\/mn-([a-f0-9]{64})\.webp$/.exec(path)?.[1]
export function managedHashes(text: string) {
  if (!text.includes('Attachments/mn-')) return []
  const ids = new Set<string>()
  for (const ref of imageReferences(text)) {
    const id = managedHash(ref.value.replace(/^(?:(?:\.\.|\.)\/)+/, ''))
    if (id) ids.add(id)
  }
  return [...ids].sort()
}
export function imageLink(from: string, path: string) {
  return relativePath(from, path)
    .split('/')
    .map((s) => encodeURIComponent(s).replaceAll('(', '%28').replaceAll(')', '%29'))
    .join('/')
}
export function copyImages(
  text: string,
  paths: string[],
  source: string,
  changes: Map<string, string>,
) {
  const resolve = imageIndex(paths)
  for (const ref of imageReferences(text).reverse()) {
    const current = resolve(ref.value, source)
    const path = current && changes.get(current)
    if (!path) continue
    const target = ref.wiki ? path : imageLink(source, path)
    text = text.slice(0, ref.from) + target + text.slice(ref.to)
  }
  return text
}
export function moveImages(text: string, paths: string[], source: string, destination: string) {
  if (!paths.length || dirname(source) === dirname(destination) || isTex(source)) return text
  const resolve = imageIndex(paths)
  for (const ref of imageReferences(text).reverse()) {
    const path = resolve(ref.value, source)
    if (!path) continue
    if (ref.wiki && resolve(ref.value, destination) === path) continue
    const target = ref.wiki ? path : imageLink(destination, path)
    text = text.slice(0, ref.from) + target + text.slice(ref.to)
  }
  return text
}
export const assetKey = (vault: string, path: string) => 'asset:' + vault + ':' + path
export function imageMime(path: string) {
  const ext = path.split('.').at(-1)?.toLowerCase()
  if (!ext || !picture.test(path)) throw new Error('Unsupported picture format.')
  return 'image/' + (ext === 'jpg' ? 'jpeg' : ext)
}
