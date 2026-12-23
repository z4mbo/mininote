import type { Note } from './model'
import { proseMask } from './markdown'
import { basename, dirname, isTex, join, keyForPath, title } from './paths'

export function linkIndex(notes: Note[]) {
  const full = new Map<string, Note>()
  const short = new Map<string, Note | null>()
  for (const n of notes) {
    if (n.trashed) continue
    const base = keyForPath(title(n.path))
    full.set(keyForPath(n.path.replace(/\.md$/i, '')), n)
    short.set(base, short.has(base) ? null : n)
  }
  return (value: string, source = '', kind: 'wiki' | 'md' = 'wiki') => {
    let name = value.replace(/\\\|/g, '|').split('|')[0].split('#')[0].trim()
    try {
      name = decodeURIComponent(name)
    } catch {
      /* literal % in a title */
    }
    const key = keyForPath(name.replace(/\.md$/i, ''))
    if (!key)
      return value.trim().startsWith('#')
        ? full.get(keyForPath(source.replace(/\.md$/i, '')))
        : undefined
    const path = (key.startsWith('/') ? key : join(dirname(source), key)).split('/')
    const resolved: string[] = []
    for (const part of path) {
      if (part === '..') {
        if (!resolved.length) return
        resolved.pop()
      } else if (part !== '.' && part) resolved.push(part)
    }
    const exact = full.get(keyForPath(resolved.join('/')))
    if (kind === 'md' || key.startsWith('/') || key.startsWith('.')) return exact
    return exact ?? full.get(key) ?? short.get(key) ?? undefined
  }
}

type Ref = {
  from: number
  to: number
  value: string
  kind: 'wiki' | 'md'
  start: number
  end: number
}
// A table cell escapes the alias separator as \|. Keep this escape outside
// the target span so renames preserve both the alias and the column count.
const wiki = /(?<![!\\])\[\[([^\[\]\n|\0]+?)(?:\\?\|[^\]\n\0]+)?\]\]/g
const md =
  /(?<![!\\])\[[^\[\]\n\0]*\]\(<?([^):\n\0]+?\.(?:md|tex))(?:#[^)\s>]*)?>?(?:\s+"[^"]*")?\)/gi
export function references(text: string): Ref[] {
  const clean = proseMask(text)
  const refs: Ref[] = []
  for (const match of clean.matchAll(wiki)) {
    const value = match[1].split('#')[0].trim()
    if (!value) continue
    const from = match.index + 2 + match[1].indexOf(value)
    refs.push({
      start: match.index,
      end: match.index + match[0].length,
      from,
      to: from + value.length,
      value,
      kind: 'wiki',
    })
  }
  for (const match of clean.matchAll(md)) {
    const value = match[1]
    if (/^\/\//.test(value)) continue
    const from = match.index + match[0].indexOf(value, match[0].indexOf('](') + 2)
    refs.push({
      start: match.index,
      end: match.index + match[0].length,
      from,
      to: from + value.length,
      value,
      kind: 'md',
    })
  }
  return refs
}
export function linkTargets(text: string) {
  return [...new Set(references(text).map((r) => r.value))]
}
export function localTags(text: string) {
  return [
    ...new Set(
      [...proseMask(text).matchAll(/(?:^|\s)#([\p{L}\d][\p{L}\d/_-]*)/gu)].map((m) =>
        m[1].toLowerCase(),
      ),
    ),
  ]
}
export function relativePath(from: string, to: string) {
  const dir = dirname(from).split('/').filter(Boolean)
  const path = to.split('/')
  while (dir.length && path.length > 1 && keyForPath(dir[0]) === keyForPath(path[0])) {
    dir.shift()
    path.shift()
  }
  return '../'.repeat(dir.length) + path.join('/')
}
export function wikiPath(path: string) {
  return path.replace(/\.md$/i, '').replace(/[%#|\[\]]/g, (c) => encodeURIComponent(c))
}
export function renamedReferences(notes: Note[], moved: Note, nextPath: string) {
  const before = linkIndex(notes)
  const after = linkIndex(notes.map((n) => (n.id === moved.id ? { ...n, path: nextPath } : n)))
  const changes = new Map<string, string>()
  for (const source of notes) {
    if (source.trashed || isTex(source.path) || !source.text.includes('[')) continue
    const sourcePath = source.id === moved.id ? nextPath : source.path
    let text = source.text
    for (const ref of references(text).sort((a, b) => b.from - a.from)) {
      const target = before(ref.value, source.path, ref.kind)
      // A rename can also redirect links between other notes by shadowing their target's name.
      if (!target) continue
      if (after(ref.value, sourcePath, ref.kind)?.id === target.id) continue
      const path = target.id === moved.id ? nextPath : target.path
      let value: string
      if (ref.kind === 'md') {
        const segments = relativePath(sourcePath, path).split('/')
        value = segments
          .map((s) => encodeURIComponent(s).replaceAll('(', '%28').replaceAll(')', '%29'))
          .join('/')
      } else {
        const simple = wikiPath(basename(path))
        value =
          !ref.value.includes('/') && after(simple, sourcePath)?.id === target.id
            ? simple
            : wikiPath(path)
        if (after(value, sourcePath)?.id !== target.id) value = '/' + wikiPath(path)
        if (/\.md$/i.test(ref.value) && !isTex(path)) value += '.md'
      }
      if (after(value, sourcePath, ref.kind)?.id === target.id)
        text = text.slice(0, ref.from) + value + text.slice(ref.to)
    }
    if (source.text !== text) changes.set(source.id, text)
  }
  return changes
}

export function graphData(notes: Note[]) {
  const live = notes.filter((n) => !n.trashed)
  const resolve = linkIndex(live)
  const neighbors = new Map(live.map((n) => [n.id, new Set<string>()]))
  const byId = new Map(live.map((n) => [n.id, n]))
  const edges: { source: string; target: string; start: number; end: number }[] = []
  const tags = new Map<string, string[]>()
  for (const n of live) {
    if (isTex(n.path)) continue
    for (const { value, kind, start, end } of n.text.includes('[') ? references(n.text) : []) {
      const to = resolve(value, n.path, kind)
      if (!to || n.id === to.id || neighbors.get(n.id)!.has(to.id)) continue
      neighbors.get(n.id)!.add(to.id)
      neighbors.get(to.id)!.add(n.id)
      edges.push({ source: n.id, target: to.id, start, end })
    }
    for (const tag of n.text.includes('#') ? localTags(n.text) : []) {
      const members = tags.get(tag)
      if (members) members.push(n.id)
      else tags.set(tag, [n.id])
    }
  }
  return { live, neighbors, edges, tags, byId }
}
