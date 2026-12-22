import { type graphData, linkIndex, references, wikiPath } from './links'
import type { Note } from './model'
import { isTex, keyForPath, title } from './paths'

export type NoteGraph = ReturnType<typeof graphData>

// Search all files, including those outside the visible graph. Exact names come
// first. Keep the path on each result so duplicate names remain distinguishable.
export function matchGraph(graph: NoteGraph, query: string, focus?: string) {
  const q = keyForPath(query.trim())
  const local = focus ? graph.neighbors.get(focus) : undefined
  const allowed = (n: Note) => !focus || n.id === focus || !!local?.has(n.id)
  if (!q) return graph.live.filter(allowed)
  if (q.startsWith('#')) {
    const ids = new Set<string>()
    for (const [tag, files] of graph.tags)
      if (keyForPath(tag).startsWith(q.slice(1))) for (const id of files) ids.add(id)
    return graph.live.filter((n) => allowed(n) && ids.has(n.id))
  }
  const buckets: Note[][] = [[], [], [], []]
  for (const n of graph.live) {
    if (!allowed(n) || !keyForPath(n.path).includes(q)) continue
    const name = keyForPath(title(n.path))
    buckets[name === q ? 0 : name.startsWith(q) ? 1 : name.includes(q) ? 2 : 3].push(n)
  }
  return buckets.flat()
}

// Render a connected neighborhood first. A large vault often has hundreds of
// unrelated files ahead of the current one in directory order.
export function neighborhood(
  graph: NoteGraph,
  candidates: Note[],
  current: string | undefined,
  max: number,
) {
  if (candidates.length <= max) return candidates
  const eligible = new Set(candidates.map((n) => n.id))
  const queue: Note[] = []
  const enqueue = (n: Note) => {
    if (queue.length < max && eligible.delete(n.id)) queue.push(n)
  }
  if (current && graph.byId.has(current)) enqueue(graph.byId.get(current)!)
  let seed = 0
  for (let i = 0; i < max; i++) {
    while (i === queue.length && seed < candidates.length) enqueue(candidates[seed++])
    if (i === queue.length) break
    for (const id of graph.neighbors.get(queue[i].id) ?? []) {
      if (eligible.has(id)) enqueue(graph.byId.get(id)!)
      if (queue.length === max) break
    }
  }
  return queue
}

// Each entry points one hop toward the start. Reuse this breadth-first search
// for every hovered destination, regardless of the graph's display limit.
export function pathsFrom(graph: NoteGraph, start: string) {
  const previous = new Map<string, string>()
  if (graph.byId.has(start)) {
    const queue = [start]
    for (let i = 0; i < queue.length; i++) {
      const current = queue[i]
      for (const next of graph.neighbors.get(current) ?? []) {
        if (next === start || previous.has(next)) continue
        queue.push(next)
        previous.set(next, current)
      }
    }
  }
  return (destination: string) => {
    const trail: Note[] = []
    let cursor: string | undefined = destination
    while (cursor && graph.byId.has(cursor)) {
      trail.push(graph.byId.get(cursor)!)
      if (cursor === start) return trail.reverse()
      cursor = previous.get(cursor)
    }
    return []
  }
}

// An innermost pair of marks at the edges of words, or a code span to leave as
// it is. `2 * 3 * 4` and `my_var_name` are the writer's own characters.
const emphasis =
  /(\x60+).*?[^\x60]\1(?!\x60)|(?<!\\|[\p{L}\p{N}](?=_))(([*_~])\3{0,2})(?=\S)((?:(?!\3).|(?<=[\p{L}\p{N}])_(?=[\p{L}\p{N}]))+)(?<=\S)\2(?<!_(?=[\p{L}\p{N}]))/gu
export function plain(text: string) {
  let old,
    bare = text
      .replace(/^\s*(?:#+\s+|[-*] (?:\[[x ]\]\s*)?|> )/, '')
      .replace(/!\[\[[^\]\n]*\]\]|!\[[^\]\n]*\]\((?:[^()\n]|\([^()\n]*\))*\)/g, '')
      .replace(
        /\[\[([^\]\n[]+)\]\]/g,
        (_, value: string) => value.split('|').at(-1)?.split('/').at(-1) ?? '',
      )
      .replace(/\[([^\]\n[]+)\]\((?:[^()\n]|\([^()\n]*\))*\)/g, '$1')
  do {
    old = bare
    bare = old.replace(emphasis, (all, tick, _marks, _mark, inside) => (tick ? all : inside))
  } while (bare !== old)
  return bare
    .replace(
      /(\x60+)(.*?[^\x60])\1(?!\x60)|\\([!-/:-@[-\x60{-~])/g,
      (_, _tick, code, sign) => code ?? sign,
    )
    .replace(/\s+/g, ' ')
}

// Rows of prose, with a sentence that was wrapped by hand put back together. A
// short line before a capital stands alone, as in jottings or a poem.
export function unwrap(text: string) {
  const alone = /^\s*(?:#|\[[^\]]+\]:|\x60{3}|~{3}|(?:[-_*=]\s*){3,}$)|^[\s\0]*$/
  const opens = /^(?:>|[-*+]\s|\d{1,9}[.)]\s)/
  const table = (row: string) => row.replace(/\[\[[^\]\n]*\]\]/g, '').includes('|')
  const rows: string[] = []
  let last = ''
  for (const row of text.split(/\r?\n/)) {
    const words = row.replace(/^\s*>/.test(last) ? /^[\s>]+/ : /^\s+/, '')
    if (
      (/^(?:\p{Ll}|\0+[^\0])/u.test(words) || (last.length > 55 && last.length < 100)) &&
      ![last, words].some((line) => alone.test(line) || table(line)) &&
      !opens.test(words) &&
      !/(?: {2}|\\)$/.test(last)
    )
      rows.push(rows.pop() + ' ' + words)
    else rows.push(row)
    last = row
  }
  return rows
}

// Show the line where the real link lives, even when walking a backlink.
// Offsets are measured in the original source, including its CRLFs and aliases.
export function mention(graph: NoteGraph, a: Note, b: Note) {
  const edge = graph.edges.find(
    (e) => (e.source === a.id && e.target === b.id) || (e.source === b.id && e.target === a.id),
  )
  if (!edge) return
  const from = graph.byId.get(edge.source)!,
    to = graph.byId.get(edge.target)!
  const { start, end } = edge
  const actual = from.text.slice(start, end)
  const alias = actual.startsWith('[[')
    ? actual.slice(2, -2).split('|')[1]
    : actual.slice(1, actual.indexOf(']('))
  return { from, to, ...fragment(from.text, start, end), word: alias?.trim() || title(to.path) }
}

export function fragment(text: string, start: number, end: number) {
  // Emphasis can open on one side of the link and close on the other.
  const marker = 'MininoteLink'
  const row = unwrap(
    text.slice(Math.max(start - 240, 0), start) + marker + text.slice(end, end + 240),
  ).find((line) => line.includes(marker))!
  let [before, after = ''] = plain(row).trim().split(marker)
  // Prefer one complete sentence over the trailing half of the previous
  // thought. Keep the link as a single word even if its title has punctuation.
  if (typeof Intl.Segmenter === 'function') {
    const complete = before + marker + after
    const sentences = new Intl.Segmenter(undefined, { granularity: 'sentence' }).segment(complete)
    const sentence = sentences.containing(before.length)
    if (sentence) {
      const offset = before.length - sentence.index
      before = sentence.segment.slice(0, offset).trimStart()
      after = sentence.segment.slice(offset + marker.length).trimEnd()
    }
  }
  if (before.length > 76) before = '…' + before.slice(-76).replace(/^\S{1,20}\s/, '')
  if (after.length > 88) after = after.slice(0, 88).replace(/\s\S{1,20}$/, '') + '…'
  return { before, after }
}

export function linkAppendix(source: Note, target: Note, notes: Note[]) {
  if (isTex(source.path) || source.id === target.id || source.trashed || target.trashed) return
  const resolve = linkIndex(notes)
  let path = wikiPath(target.path)
  if (resolve(path, source.path)?.id !== target.id) path = '/' + path
  if (resolve(path, source.path)?.id !== target.id) return
  const ending = source.text.includes('\r\n') ? '\r\n' : '\n'
  const gap =
    !source.text || source.text.endsWith(ending + ending)
      ? ''
      : source.text.endsWith(ending)
        ? ending
        : ending + ending
  const line = '[[' + path + ']]'
  const text = source.text + gap + line + (source.text.endsWith(ending) ? ending : '')
  if (!references(text).some((r) => r.start === source.text.length + gap.length)) return
  return { line, text }
}
