import { linkIndex, references } from './links'
import { phraseMask, wordPattern } from './markdown'
import { isTex, keyForPath, title } from './paths'
import { stop, titles, word } from './vocabulary'
import type { Note } from './model'

export type Span = { from: number; to: number }
export type Relation = {
  id: string
  kind: 'outgoing' | 'incoming' | 'related'
  left?: Span
  right?: Span
}

export function eligible(n: Note) {
  return (
    !n.trashed &&
    !isTex(n.path) &&
    !/^Templates\//i.test(n.path) &&
    !/^\uFEFF?---[ \t]*\r?\nmininote: (?:flashcards|quiz)\b/.test(n.text)
  )
}

// Keep all source positions intact. A suggestion must never point inside
// metadata, existing links, code, math, comments, a reference or a table.
export function matchable(text: string) {
  return phraseMask(text)
    .replace(/^\uFEFF?---[ \t]*\r?\n[\s\S]*?\r?\n(?:---|\.\.\.)[ \t]*(?=\r?\n|$)/, (s) =>
      '\0'.repeat(s.length),
    )
    .replace(/^[ \t]*\[[^\[\]\n]+\]:[^\n]*|^.*\|.*$|(?:file:\/\/|www\.|data:|mailto:)\S+/gim, (s) =>
      '\0'.repeat(s.length),
    )
}

type Hit = Span & { count: number; size: number }
type Index = Map<string, Hit>
function phrases(text: string, dictionary?: Index) {
  const found: Index = new Map()
  let previous = '',
    prior = '',
    position = 0,
    start = 0,
    end = 0
  function add(key: string, from: number, to: number, size: number) {
    const old = found.get(key)
    if (old) old.count++
    else if (!dictionary || dictionary.has(key)) found.set(key, { from, to, size, count: 1 })
  }
  for (const token of text.matchAll(word)) {
    const value = token[0]
    const key = value.toLowerCase()
    const before = token.index
    if (
      value.length > 62 ||
      value.length < 2 ||
      stop.has(key) ||
      (key.length < 3 && !/^[\p{Lu}\d]+$/u.test(value))
    ) {
      prior = previous = ''
      continue
    }
    const to = before + value.length
    if (/\p{L}/u.test(value)) add(key, before, to, 1)
    if (previous && before - end <= 3 && /^[ \t]+$/.test(text.slice(end, before))) {
      if (prior) add(prior + ' ' + previous + ' ' + key, start, to, 3)
      add(previous + ' ' + key, position, to, 2)
      prior = previous
      start = position
    } else prior = ''
    previous = key
    position = before
    end = to
    // Put a ceiling on temporary memory for one abnormally long page.
    if (found.size >= (dictionary ? 96 : 50000)) break
  }
  return found
}

function titleIsSpecific(name: string) {
  return (
    name.length >= 2 &&
    name.length <= 78 &&
    !/[\[\]\r\n|]/.test(name) &&
    !stop.has(keyForPath(name)) &&
    !/^untitled(?: \d+)?$/i.test(name)
  )
}

function refersTo(n: Note, id: string, resolve: ReturnType<typeof linkIndex>) {
  return (
    n.text.includes('[') &&
    references(n.text).some((r) => resolve(r.value, n.path, r.kind)?.id === id)
  )
}

// One worker pass over the other pages. Retain the locations and frequencies
// of phrases shared with the open page, never a copy of the entire vocabulary.
export function discover(source: Note, notes: Note[]) {
  if (!eligible(source)) return []
  const resolve = linkIndex(notes)
  const linked = new Set(
    references(source.text).map((r) => resolve(r.value, source.path, r.kind)?.id),
  )
  const pages = notes.filter((n) => n.id !== source.id && eligible(n) && !linked.has(n.id))
  const prose = matchable(source.text)
  const index = phrases(prose)
  const own = title(source.path)
  const mentions = titleIsSpecific(own) ? wordPattern(own) : undefined
  const forward = new Map<string, Span>()
  titles(pages)(prose, (name, offset) => {
    const key = keyForPath(name)
    if (forward.has(key) || !titleIsSpecific(name)) return
    const here = prose.slice(offset, offset + name.length)
    // NFC or case folding can shift an index. Verify against original bytes.
    if (keyForPath(here) !== key) {
      const instead = wordPattern(name).exec(prose)
      if (!instead) return
      offset = instead.index
    }
    forward.set(key, { from: offset, to: offset + name.length })
  })
  const frequency = new Map<string, number>()
  const possible: { note: Note; hits: Index; exact?: Relation }[] = []
  for (const note of pages) {
    const content = matchable(note.text)
    const named = forward.get(keyForPath(title(note.path)))
    const other = mentions?.exec(content)
    const hits = phrases(content, index)
    for (const key of hits.keys()) frequency.set(key, (frequency.get(key) ?? 0) + 1)
    if ((!named && !other && !hits.size) || refersTo(note, source.id, resolve)) continue
    const exact: Relation | undefined = named
      ? { id: note.id, kind: 'outgoing', left: named }
      : other
        ? {
            id: note.id,
            kind: 'incoming',
            right: { from: other.index, to: other.index + other[0].length },
          }
        : undefined
    possible.push({ note, hits, exact })
  }
  const ranked: { candidate: Relation; score: number; path: string }[] = []
  for (const { note, hits, exact } of possible) {
    let best = 0,
      supporting = 0
    let choice: Relation | undefined
    const distinct = new Set<string>()
    for (const [key, hit] of hits) {
      const match = index.get(key)!
      const count = frequency.get(key)!
      if (!/\p{L}/u.test(key)) continue
      // Give a rare, concrete phrase preference over boilerplate shared
      // by every entry made with the same template.
      if (pages.length >= 8 && count > Math.max(3, pages.length * 0.37)) continue
      const rarity = Math.log(1 + (pages.length + 1) / (count + 1))
      const weight = (hit.size * hit.size + Math.min(key.length, 26) / 20) * rarity
      if (hit.size === 1 && key.length >= 4) distinct.add(key)
      if (weight > best) {
        best = weight
        choice = {
          id: note.id,
          kind: 'related',
          left: { from: match.from, to: match.to },
          right: { from: hit.from, to: hit.to },
        }
      }
      supporting += Math.min(weight, 2)
    }
    const candidate = exact ?? choice
    if (!candidate) continue
    if (!exact) {
      const phrase = source.text.slice(candidate.left!.from, candidate.left!.to)
      if (!/[ \t]/.test(phrase) && distinct.size < 2 && !/^\p{Lu}[\p{L}-]{8,}$/u.test(phrase))
        continue
    }
    ranked.push({
      candidate,
      path: note.path,
      score: (exact ? 1000 : 0) + best + Math.min(supporting, 20) * 0.4,
    })
  }
  return ranked
    .sort((a, b) => b.score - a.score || a.path.localeCompare(b.path))
    .slice(0, 40)
    .map((r) => r.candidate)
}
