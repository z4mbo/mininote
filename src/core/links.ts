import type { Note } from './model'
import { dirname, join, keyForPath, title } from './paths'

export function linkIndex(notes: Note[]) {
  const full = new Map<string, Note>()
  const short = new Map<string, Note | null>()
  for (const n of notes) {
    if (n.trashed) continue
    const base = keyForPath(title(n.path))
    full.set(keyForPath(n.path.replace(/\.md$/i, '')), n)
    short.set(base, short.has(base) ? null : n)
  }
  return (value: string, source = '') => {
    let name = value.split('|')[0].split('#')[0].trim()
    try {
      name = decodeURIComponent(name)
    } catch {
      /* literal % in a title */
    }
    const key = keyForPath(name.replace(/\.md$/i, ''))
    const path = join(dirname(source), key).split('/')
    const resolved: string[] = []
    for (const part of path) {
      if (part === '..') resolved.pop()
      else if (part !== '.' && part) resolved.push(part)
    }
    return full.get(keyForPath(resolved.join('/'))) ?? full.get(key) ?? short.get(key) ?? undefined
  }
}

export function linkTargets(text: string) {
  const clean = text
    .replace(/^(?:\x60{3}|~{3})[^\n]*\n[\s\S]*?^(?:\x60{3}|~{3})[ \t]*$/gm, '')
    .replace(/\x60[^\x60\n]*\x60/g, '')
  const wiki = [...clean.matchAll(/(?<!!)\[\[([^\[\]\n|]+?)(?:\|[^\]\n]+)?\]\]/g)].map((m) =>
    m[1].trim(),
  )
  const md = [
    ...clean.matchAll(/(?<!!)\[[^\]\n]*\]\(<?([^):\n]+?\.md)(?:#[^)\s>]*)?>?(?:\s+"[^"]*")?\)/gi),
  ].map((m) => m[1])
  return [...new Set([...wiki, ...md])]
}
export function localTags(text: string) {
  return [
    ...new Set(
      [...text.matchAll(/(?:^|\s)#([\p{L}\d][\p{L}\d/_-]*)/gu)].map((m) => m[1].toLowerCase()),
    ),
  ]
}
export function graphData(notes: Note[]) {
  const live = notes.filter((n) => !n.trashed)
  const resolve = linkIndex(live)
  const neighbors = new Map(live.map((n) => [n.id, new Set<string>()]))
  const edges: { source: string; target: string }[] = []
  const tags = new Map<string, string[]>()
  for (const n of live) {
    for (const value of linkTargets(n.text)) {
      const to = resolve(value, n.path)
      if (!to || n.id === to.id || neighbors.get(n.id)!.has(to.id)) continue
      neighbors.get(n.id)!.add(to.id)
      neighbors.get(to.id)!.add(n.id)
      edges.push({ source: n.id, target: to.id })
    }
    for (const tag of localTags(n.text)) tags.set(tag, [...(tags.get(tag) ?? []), n.id])
  }
  return { live, neighbors, edges, tags }
}
