import { literal } from '../core/markdown'
import { wikiPath } from '../core/links'
import type { Note } from '../core/model'
import { isTex, title } from '../core/paths'
import { taskPrompt } from './tasks'

export type Evidence = { note: Note; excerpt: string; hits: string[]; art?: string; artY?: number }
export type Reading = { question: string; found: Evidence[]; selected: string[]; saved?: boolean }
export type PassageSelection = { reading: Reading; purpose: Purpose }
export type Purpose = 'ask' | 'flashcards' | 'quiz' | 'collect'
export function passageQuestion(purpose: Purpose, count: number) {
  switch (purpose) {
    case 'ask':
      return count === 1 ? 'What does this passage mean?' : 'What connects these passages?'
    case 'collect':
      return 'Collected passages'
    case 'flashcards':
      return 'Make flashcards for the key ideas.'
    case 'quiz':
      return 'Test my understanding of the key ideas.'
  }
}
const common = new Set(
  (
    'a an the this that my i to we for and of in me it what where when who why with which do does did have had how should would are is can at or on about from some remind find notes note read wrote write know tell learn there any was get bring show as make things has into best be your our you so if all most want also could must will need go give say says include ' +
    'la il lo un una gli le che da di dei del della nel con al per come cosa dove chi mi ho su sono fare si non tra nei alla sui mie dai miei mio appunti puoi fammi nelle sul degli io quali quale devo quando cerco trovare dammi perché perche alle sulla'
  ).split(' '),
)
function terms(question: string) {
  const words = [...question.toLowerCase().matchAll(/[\p{L}\d][\p{L}\d+#'-]*/gu)].map((m) =>
    m[0].replace(/^[-']+|[-']+$/g, ''),
  )
  const meaningful = [...new Set(words.filter((w) => w && w.length <= 80 && !common.has(w)))]
  return meaningful.slice(0, 14)
}
function wordVariants(key: string) {
  const lower = literal(key)
  if (/^[a-z]{4,}ies$/.test(key)) return lower.slice(0, -3) + '(?:y|ies)'
  if (/^[a-z]{4,}s$/.test(key) && !/(?:us|is|ss)$/.test(key)) return lower + '?'
  if (/^[a-z]{3,}y$/.test(key)) return lower.slice(0, -1) + '(?:y|ies)'
  if (/^[a-z]{3,}$/.test(key)) return lower + 's?'
  return lower
}
export function searchable(n: Note) {
  return (
    !n.trashed &&
    !/^Templates\//i.test(n.path) &&
    !/^\uFEFF?---\r?\nmininote: (?:flashcards|quiz)\r?\n/.test(n.text)
  )
}
export function modelText(text: string, tex = false) {
  // Extract only readable text. Never send paths, image data or whole note
  // objects along with a selected passage.
  let source = text.replaceAll('\r\n', '\n').replaceAll('\r', '\n')
  if (tex)
    source = source
      .replace(/(?<!\\)%[^\n]*/g, '')
      .replace(
        /\\(?:input|include|includegraphics|bibliography|usepackage)(?:\[[^\]\n]*\])?\{[^}\n]*\}/g,
        '',
      )
  return source
    .replace(/^\uFEFF?---[ \t]*\n[\s\S]*?\n(?:---|\.\.\.)[ \t]*(?=\n|$)/, '')
    .replace(/<!--[\s\S]*?(?:-->|$)|%%[\s\S]*?(?:%%|$)/g, ' ')
    .replace(/!\[\[[^\[\]\n]*\]\]|!\[[^\[\]\n]*\]\((?:[^()\n]|\([^()\n]*\))*\)/g, '')
    .replace(
      /\[\[([^\[\]\n|]+)(?:\|([^\]\n]+))?\]\]/g,
      (_, name: string, alias?: string) => alias ?? name.split('/').at(-1)?.split('#')[0] ?? '',
    )
    .replace(/\[([^\[\]\n]+)\]\((?:[^()\n]|\([^()\n]*\))*\)/g, '$1')
    .replace(/^[ \t]*\[[^\[\]\n]+\]:[^\n]*/gm, '')
    .replace(/<\/?[A-Za-z][^<>\n]*>/g, ' ')
    .replace(/(?:https?:\/\/|data:|file:\/\/|mailto:|www\.)\S+/gi, '')
}

export function visibleText(note: Note) {
  return modelText(note.text, isTex(note.path))
    .replace(/^(?:[ \t]*#{1,6}[ \t]+|[ \t]*> )/gm, '')
    .replace(/^[ \t]*(?:[-*+]|\d+\.)[ \t]+(?:\[[xX ]\][ \t]+)?/gm, '• ')
    .replace(/[*\x60~]+|(?<![\p{L}\d_])_+|(?<!_)_+(?![\p{L}\d_])/gu, '')
    .replace(/^[ \t]*$/gm, '')
    .trim()
}
const excerptSize = 350
function around(text: string, at: number) {
  const anchor = Math.max(at, 0)
  const before = text.lastIndexOf('\n\n', anchor)
  const after = text.indexOf('\n\n', anchor)
  let start = Math.max(anchor - 132, before < 0 ? 0 : before + 2)
  const end = Math.min(start + excerptSize, after < 0 ? text.length : after)
  const cropped = before < 0 ? start > 0 : start > before + 2
  if (cropped) {
    const space = text.indexOf(' ', start)
    if (space !== -1 && space < anchor) start = space + 1
  }
  let value = text.slice(start, end).trim().replace(/^• /, '').replace(/\s+/g, ' ')
  const truncated = end < text.length && end !== after
  if (truncated) value = value.replace(/\s\S{1,24}$/, '')
  return (cropped ? '…' : '') + value + (truncated ? '…' : '')
}
type Candidate = {
  note: Note
  excerpt: string
  hits: Set<string>
  head: Set<string>
  whole: Set<string>
}
function matcher(question: string) {
  const keys = terms(question)
  if (!keys.length) throw Error('Include a topic, place or name from your notes.')
  // One literal pass per field, including titles with punctuation like C++.
  const word = keys.map((k, i) => '(?<w' + i + '>' + wordVariants(k) + ')').join('|')
  const pattern = new RegExp('(?<![\\p{L}\\d])(?:' + word + ')(?![\\p{L}\\d])', 'giu')
  function run(text: string) {
    const hits = new Set<string>()
    let index = -1,
      count = 0
    for (const m of text.matchAll(pattern)) {
      if (index === -1) index = m.index
      hits.add(m[0])
      if (hits.size >= 28 || ++count >= 180) break
    }
    return { hits, index }
  }
  function canonical(text: string) {
    const result = new Set<string>()
    for (const m of text.matchAll(pattern)) {
      for (let i = 0; i < keys.length; i++)
        if (m[i + 1]) {
          result.add(keys[i])
          break
        }
      if (result.size === keys.length) break
    }
    return result
  }
  return (note: Note): Candidate | undefined => {
    if (!searchable(note)) return
    const name = title(note.path)
    if (!pattern.test(name + '\n' + note.text)) {
      pattern.lastIndex = 0
      return
    }
    pattern.lastIndex = 0
    const stripped = visibleText(note)
    if (!stripped) return
    const head = canonical(name)
    let top = -1,
      index = -1

    // Select a single coherent paragraph in each note, not a title plus
    // unrelated text from another part of the document.
    for (const m of stripped.matchAll(/(?:^|\n\n)([\s\S]*?)(?=\n\n|$)/g)) {
      const block = m[1]
      if (!block.trim()) continue
      const { hits, index: at } = run(block)
      if (!hits.size && !head.size) continue
      const places = canonical([...hits].join(' '))

      const score =
        places.size * 4 +
        Math.min(1, block.length / 80) +
        Math.min(0.7, hits.size * 0.08) -
        (!hits.size ? Math.min(1, m.index / 600) : 0)
      if (score > top) {
        top = score
        index = m.index + (m[0].length - block.length) + Math.max(0, at)
      }
    }
    if (index < 0) return
    const excerpt = around(stripped, index)
    if (!excerpt) return
    const hits = run(excerpt).hits
    if (!hits.size && !head.size) return
    return {
      note,
      excerpt,
      head,
      hits,
      whole: new Set([...head, ...canonical([...hits].join(' '))]),
    }
  }
}

export async function findEvidence(
  notes: Note[],
  question: string,
  signal?: AbortSignal,
): Promise<Evidence[]> {
  const match = matcher(question.trim().slice(0, 640))
  const candidates: Candidate[] = []
  const frequency = new Map<string, number>()
  let time = performance.now()
  for (const note of notes) {
    if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError')
    const result = match(note)
    if (result) {
      candidates.push(result)
      for (const word of result.whole) frequency.set(word, (frequency.get(word) ?? 0) + 1)
    }
    if (performance.now() - time > 9) {
      await new Promise((resolve) => setTimeout(resolve, 0))
      time = performance.now()
    }
  }
  function score(entry: Candidate) {
    let rank = 0
    for (const word of entry.whole) {
      const weight = 1 + Math.log(1 + candidates.length / (frequency.get(word) ?? 1))
      rank += weight * (entry.head.has(word) ? 1.45 : 1)
    }
    return rank * (1 + 0.18 * entry.whole.size)
  }
  return candidates
    .map((c) => ({ candidate: c, score: score(c) }))
    .sort((a, b) => b.score - a.score || b.candidate.note.modified - a.candidate.note.modified)
    .slice(0, 6)
    .map(({ candidate: { note, excerpt, hits } }) => ({ note, excerpt, hits: [...hits] }))
}

export function readingWindow(item: Evidence) {
  const clean = visibleText(item.note)
  const fragment = item.excerpt.replace(/^…|…$/g, '')
  const phrase = new RegExp(literal(fragment).replaceAll(' ', '\\s+'))
  const hit = phrase.exec(clean)
  if (!hit) return { before: '', fragment, after: '' }
  const i = hit.index,
    j = i + hit[0].length
  return {
    before: (i > 1500 ? '…' : '') + clean.slice(Math.max(0, i - 1500), i),
    fragment: hit[0],
    after: clean.slice(j, j + 1500) + (j + 1500 < clean.length ? '…' : ''),
  }
}

export function evidenceText(items: Evidence[]) {
  return items
    .map(({ note, excerpt }, i) => '[' + (i + 1) + '] ' + title(note.path) + '\n' + excerpt)
    .join('\n\n')
}
export function questionPrompt(question: string, items: Evidence[]) {
  return (
    taskPrompt('ask', evidenceText(items), question) +
    '\n\nUse only the numbered excerpts. Cite a source for each factual claim with a separate [1], [2] etc. marker immediately after the claim. Use only numbers present above. Never invent a citation. If these excerpts are insufficient, say what is missing. Return plain text with citation markers.'
  )
}
export function citationLink(n: Note) {
  const caption = title(n.path)
    .replace(/[\[\]|\r\n]/g, ' ')
    .trim()
  return '[[/' + wikiPath(n.path) + (caption ? '|' + caption : '') + ']]'
}
export function citedMarkdown(body: string, items: Evidence[]) {
  const cited = new Set<number>()
  const text = body.replace(/(?<!\[)\[(\d{1,2})\](?![\](])/g, (marker, index: string) => {
    const i = Number(index) - 1
    if (!items[i]) return marker
    cited.add(i)
    return citationLink(items[i].note)
  })
  const rest = items.filter((_, i) => !cited.has(i))
  if (!rest.length) return text
  return (
    text.trimEnd() +
    '\n\n## Sources\n\n' +
    rest.map((item) => '- ' + citationLink(item.note)).join('\n')
  )
}
