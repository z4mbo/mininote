import { basename, dirname, join, keyForPath, validPart } from './paths'
export const picture = /\.(?:png|jpe?g|webp|gif|avif)$/i
export const pictureLimit = 12 * 1024 * 1024
export function imagePath(paths: string[], value: string, source: string) {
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
  const exact =
    paths.find((p) => keyForPath(p) === keyForPath(relative.join('/'))) ??
    paths.find((p) => keyForPath(p) === keyForPath(ref))
  if (exact) return exact
  if (ref.includes('/')) return
  const matches = paths.filter((p) => keyForPath(basename(p)) === keyForPath(ref))
  return matches.length === 1 ? matches[0] : undefined
}
export function imageMime(path: string) {
  const ext = path.split('.').at(-1)?.toLowerCase()
  if (!ext || !picture.test(path)) throw new Error('Unsupported picture format.')
  return 'image/' + (ext === 'jpg' ? 'jpeg' : ext)
}
