import { eligible, type Relation, type Span } from '../core/discover'
import { linkIndex, references } from '../core/links'
import { proseMask } from '../core/markdown'
import { wordsIn, type Note } from '../core/model'
import { quotation } from '../core/outline'
import { title } from '../core/paths'
import { fragment, plain, unwrap } from '../core/trails'

// A remark for the margin. `quote` is the passage it belongs to on the open
// page. Everything here is read from the vault itself, without a model.
export type Spark = {
  label: string
  before: string
  word: string
  after: string
  quote?: string
  note?: Note
  kind?: keyof typeof naming
  link?: boolean
  act?: string
  ask?: string
}

const naming = {
  related: (name: string) => 'Also in ' + name,
  outgoing: (name: string) => 'You mention ' + name,
  incoming: (name: string) => name + ' mentions this note',
  backlink: (name: string) => name + ' links here',
}
const words = (text: string) => text.trim().split(/\s+/).length
// Code and math stay in a quotation. Only what the page hides is left out.
const readable = (text: string) => proseMask(text, true).replace(/\0/g, ' ')
// What the page draws otherwise than it is written. No quotation runs across it.
const drawn = /!\[\[[^\]\n]*\]\]|!\[[^\]\n]*\]\([^)\n]*\)|<\/?[A-Za-z][^<>\n]*>/g
const math = /\$(?!\s)(?:\\.|[^\n$\\])*[^\s$\\]\$(?!\d)/g
const signs: Record<string, string> = { lt: '<', gt: '>', amp: '&', nbsp: ' ' }
const decode = (text: string) => text.replace(/&(lt|gt|amp|nbsp);/g, (_, sign) => signs[sign])
// The longest run of words that the page shows just as they are.
const run = (text: string) =>
  text
    .split(/\0|&(?:#\w+|[A-Za-z]\w*);/)
    .map((part) => part.trim())
    .reduce((a, b) => (/[\p{L}\p{N}]/u.test(b) && b.length > a.length ? b : a), '')
function around({ text }: Note, { from, to }: Span, word = text.slice(from, to)) {
  return { ...fragment(readable(text), from, to), word }
}

export function related(source: Note, match: Relation, notes: Note[]): Spark | undefined {
  const note = notes.find((n) => n.id === match.id && !n.trashed)
  if (!note) return
  const name = title(note.path)
  const quote = match.left && source.text.slice(match.left.from, match.left.to)
  const shared = match.right && note.text.slice(match.right.from, match.right.to)
  const about = { label: naming[match.kind](name), kind: match.kind, quote, note, link: true }
  // One everyday word in both notes says nothing about either. Two words
  // together, or a name, might.
  if (match.kind === 'related' && ![quote, shared].every((s) => /\s|^\p{Lu}/u.test(s ?? ''))) return
  if (match.right) return { ...around(note, match.right), ...about }
  const line = readable(note.text)
    .split(/\r?\n/)
    .map((row) => plain(row).trim())
    .find(Boolean)
  if (!line) return
  const before = line.length > 130 ? line.slice(0, 126).replace(/\s+\S*$/, '') + '…' : line
  return { before, word: '', after: '', ...about }
}

export function backlink(source: Note, notes: Note[], from = notes): Spark | undefined {
  const resolve = linkIndex(notes)
  for (const note of from) {
    if (note.id === source.id || !eligible(note) || !note.text.includes('[')) continue
    const ref = references(note.text).find(
      (r) => resolve(r.value, note.path, r.kind)?.id === source.id,
    )
    if (!ref) continue
    const label = naming.backlink(title(note.path))
    const { word } = quotation(note, ref, source.path)
    return {
      label,
      kind: 'backlink',
      ...around(note, { from: ref.start, to: ref.end }, word),
      note,
    }
  }
}

// The vault is read once for each page. Later changes only rename a remark, or
// retire it when its words, its note or the need for a link are gone.
export function standing(spark: Spark, source: Note, notes: Note[]): Spark | undefined {
  const note = notes.find((n) => n.id === spark.note?.id && !n.trashed)
  if (!note || !spark.kind) return
  // A namesake elsewhere decides where a short link leads.
  const near = notes.filter((n) => [source, note].some((p) => title(p.path) === title(n.path)))
  if (spark.kind === 'backlink') return backlink(source, near, [note])
  if (!note.text.includes(spark.word) || !source.text.includes(spark.quote ?? '')) return
  const resolve = linkIndex(near)
  const linked = [source, note].some((page) =>
    references(page.text).some((r) => {
      const target = resolve(r.value, page.path, r.kind)
      return target && target.id !== page.id && [source.id, note.id].includes(target.id)
    }),
  )
  if (!linked) return { ...spark, note, label: naming[spark.kind](title(note.path)) }
}

function sentences(text: string) {
  if (typeof Intl.Segmenter !== 'function') return text.split(/(?<=[.!?])\s+/)
  const parts: string[] = []
  for (const { segment } of new Intl.Segmenter(undefined, { granularity: 'sentence' }).segment(
    text,
  )) {
    // A mark with no space after it is inside a word or an address.
    if (/[.!?]$/.test(parts.at(-1) ?? '')) parts.push(parts.pop() + segment)
    else parts.push(segment)
  }
  return parts.map((s) => s.trim())
}

// The end of a long note is where the writing is. Start on a line of its own.
function start(text: string) {
  const from = text.length - 60000
  if (from <= 0) return 0
  const cut = /^[^\n]*\n(?=\s*\S)|^[^]*?[.!?]\s+/.exec(text.slice(from))
  return from + (cut?.[0].length ?? 0)
}

// Up to two remarks about the writing. The most particular ones win.
export function observe(note: Note): Spark[] {
  if (!eligible(note)) return []
  const from = start(note.text)
  // Mask the whole note first, or a cut could turn a code block inside out.
  // What cannot be quoted keeps its place, so no sentence closes over a gap.
  const text = proseMask(note.text).slice(from).replace(drawn, '\0')
  if (!/[^\s\0]/.test(text))
    return [
      { label: 'To begin, on the page', before: 'What did you notice today?', word: '', after: '' },
    ]
  const found: Spark[] = []
  const all: string[] = []
  const prose: string[] = []
  const cited: string[] = []
  const tasks = unwrap(readable(note.text).slice(from)).flatMap((row) => {
    const task = /^\s*[-*+]\s+\[ \]\s+(.+)/.exec(row)?.[1]
    if (!task) return []
    return {
      name: decode(plain(task)).trim(),
      quote: run(plain(task.replace(math, '\0').replace(drawn, '\0'))),
    }
  })
  for (const row of unwrap(text)) {
    const line = row.replace(/^[\s>]+/, '')
    if (/^(?:#|[-*+]\s|\d+[.)]\s|\[[^\]]+\]:|\[!)/.test(line)) continue
    if (line.replace(/\[\[[^\]\n]*\]\]/g, '').includes('|')) continue
    const said = sentences(plain(line)).filter((s) => s && !s.includes('\0'))
    all.push(...said)
    ;(/^\s*>/.test(row) ? cited : prose).push(...said)
  }
  const question = all.findLast((s) => s.endsWith('?') && words(s) > 3 && s.length < 180)
  if (question)
    found.push({
      label: 'A question left open',
      before: decode(question),
      word: '',
      after: '',
      quote: run(question),
      act: 'Ask about this',
      ask: 'Help me think through this question from my note: “' + question + '”',
    })
  const long = prose.find((s) => words(s) > 42)
  if (long) {
    const opening = long.split(/\s+/).slice(0, 7).join(' ')
    found.push({
      label: 'A long breath',
      before: '“' + decode(opening) + '…” runs to ',
      word: words(long) + ' words',
      after: '.',
      quote: run(opening),
      act: 'Ask for a shorter version',
      ask: 'Suggest a shorter version of this sentence in the same voice: “' + long + '”',
    })
  }
  const count = wordsIn(note.text)
  if (count > 320 && !/^#{1,6}\s/m.test(note.text))
    found.push({
      label: 'Finding its shape',
      before: 'You have ',
      word: count + ' words',
      after: ' here, and no heading yet.',
      act: 'Ask for headings',
      ask: 'Suggest a few plain headings for this note and where each one belongs.',
    })
  if (tasks.length) {
    // A part of a task that is also said elsewhere could point there instead.
    const [{ name, quote }] = tasks
    const said = plain(readable(note.text)).toLowerCase().split(quote.toLowerCase()).length - 1
    const cited = quote === name || said < 2 ? quote : ''
    found.push({
      label: tasks.length === 1 ? 'Still open' : 'First of ' + tasks.length + ' open tasks',
      before: name,
      word: '',
      after: '',
      quote: cited,
      act: cited && 'Show on the page',
    })
  }
  // Words set apart by the writer say more than the last sentence.
  const thought = [...prose, ...cited].findLast(
    (s) => s !== question && words(s) > 4 && s.length < 150,
  )
  if (thought)
    found.push({
      label: 'A line to follow',
      before: decode(thought),
      word: '',
      after: '',
      quote: run(thought),
      act: 'Ask how to continue',
      ask: 'Suggest three ways to continue from this line: “' + thought + '”',
    })
  return found.slice(0, 2)
}
