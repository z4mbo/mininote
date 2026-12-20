import {
  availablePath,
  dirname,
  extension,
  keyForPath,
  MAX_FILES,
  MAX_NOTE_BYTES,
  MAX_VAULT_BYTES,
  title,
  validatePath,
} from '../core/paths'
import { isCover } from '../core/covers'

export interface FileInfo {
  path: string
  hash: string
  size: number
  modified: number
  favorite?: boolean
  cover?: string
  coverY?: number
}
export interface Manifest {
  schema: 1
  files: FileInfo[]
}
export type ChangeSet = { data: Manifest; conflicts: Map<string, string> }
const invalid = () =>
  new Error('This server returned an invalid vault. Local notes have been left alone.')
export function validate(data: Manifest): Manifest {
  if (!data || data.schema !== 1 || !Array.isArray(data.files) || data.files.length > MAX_FILES)
    throw invalid()
  const seen = new Set<string>()
  const enc = new TextEncoder()
  let size = 0
  const files = data.files.map((f) => {
    if (
      !f ||
      typeof f.path !== 'string' ||
      typeof f.hash !== 'string' ||
      !/^[a-f0-9]{64}$/.test(f.hash) ||
      !Number.isSafeInteger(f.size) ||
      f.size < 0 ||
      f.size > MAX_NOTE_BYTES ||
      !Number.isSafeInteger(f.modified) ||
      f.modified < 0 ||
      f.modified > 8640000000000000
    )
      throw invalid()
    const path = validatePath(f.path)
    if (
      path.split('/').some((s) => s.toLowerCase() === 'node_modules' || enc.encode(s).length > 255)
    )
      throw invalid()
    const key = keyForPath(path)
    if (seen.has(key)) throw invalid()
    seen.add(key)
    size += f.size
    if (size > MAX_VAULT_BYTES) throw new Error('Vault exceeds the current 64 MB text limit.')
    const entry: FileInfo = { path, hash: f.hash, size: f.size, modified: f.modified }
    if (f.favorite === true) entry.favorite = true
    if (isCover(f.cover)) {
      entry.cover = f.cover
      if (
        typeof f.coverY === 'number' &&
        Number.isInteger(f.coverY) &&
        f.coverY >= 0 &&
        f.coverY <= 100
      )
        entry.coverY = f.coverY
    }
    return entry
  })
  for (const key of seen) {
    let parent = dirname(key)
    while (parent) {
      if (seen.has(parent)) throw invalid()
      parent = dirname(parent)
    }
  }
  files.sort((a, b) => (a.path === b.path ? 0 : a.path < b.path ? -1 : 1))
  return { schema: 1, files }
}

// Timestamps describe when a file was written. They are never used as a tie
// breaker, since the clocks of offline devices need not agree.
export function same(a?: FileInfo, b?: FileInfo) {
  return (
    a === b ||
    !!(
      a &&
      b &&
      a.path === b.path &&
      a.hash === b.hash &&
      !!a.favorite === !!b.favorite &&
      a.cover === b.cover &&
      a.coverY === b.coverY
    )
  )
}
export function equivalent(a: Manifest, b: Manifest) {
  return a.files.length === b.files.length && a.files.every((f, i) => same(f, b.files[i]))
}
function mapped(data: Manifest) {
  return new Map(data.files.map((f) => [keyForPath(f.path), f]))
}
function alternate(file: FileInfo, paths: Set<string>) {
  const suffix = ' (conflict ' + file.hash.slice(0, 7) + ')'
  let base = title(file.path).slice(0, 119)
  const enc = new TextEncoder()
  while (enc.encode(base).length > 214) base = base.slice(0, -1)
  const folder = dirname(file.path)
  const stem = base.trimEnd() + suffix
  try {
    return availablePath(folder, stem, paths, extension(file.path))
  } catch {
    return availablePath('', stem, paths, extension(file.path))
  }
}
export function merge(base: Manifest, local: Manifest, remote: Manifest): ChangeSet {
  const before = mapped(base),
    here = mapped(local),
    there = mapped(remote)
  const keys = new Set([...here.keys(), ...there.keys()])
  const taken = new Set(keys)
  const files: FileInfo[] = []
  const conflicts = new Map<string, string>()
  for (const key of keys) {
    const b = before.get(key),
      l = here.get(key),
      r = there.get(key)
    if (same(l, r) || same(l, b)) {
      if (r) files.push(r)
      continue
    }
    if (same(r, b)) {
      if (l) files.push(l)
      continue
    }
    // An edit concurrent with a deletion survives.
    if (!l || !r) {
      files.push((l ?? r)!)
      continue
    }
    if (l.hash !== r.hash && l.hash !== b?.hash && r.hash !== b?.hash) {
      const path = alternate(l, taken)
      taken.add(keyForPath(path))
      conflicts.set(key, path)
      files.push(r, { ...l, path })
      continue
    }
    const body = l.hash !== b?.hash ? l : r
    const art = l.cover === b?.cover && l.coverY === b?.coverY ? r : l
    const favorite = !!l.favorite === !!b?.favorite ? r.favorite : l.favorite
    files.push({
      ...body,
      path: r.path,
      modified: Math.max(l.modified, r.modified),
      cover: art.cover,
      coverY: art.coverY,
      favorite,
    })
  }
  return { data: validate({ schema: 1, files }), conflicts }
}
