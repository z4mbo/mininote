import { eligible, type Relation, type Span } from '../core/discover'
import { linkIndex, references } from '../core/links'
import { proseMask } from '../core/markdown'
import { wordsIn, type Note } from '../core/model'
import { title } from '../core/paths'
import { fragment, plain } from '../core/trails'

// A remark for the margin. `quote` is the passage it belongs to on the open
// page. Everything here is read from the vault itself, without a model.
export type Spark = {
  label: string
  before: string
  word: string
  after: string
  quote?: string
  note?: Note
  link?: boolean
  act?: string
  ask?: string
}

const words = (text: string) => text.trim().split(/\s+/).length
const readable = (text: string) => proseMask(text).replace(/\0/g, ' ')
function around({ text }: Note, { from, to }: Span, word = text.slice(from, to)) {
  return { ...fragment(readable(text), from, to), word }
}

export function related(source: Note, match: Relation, notes: Note[]): Spark | undefined {
  const note = notes.find((n) => n.id === match.id && !n.trashed)
  if (!note) return
  const name = title(note.path)
  const quote = match.left && source.text.slice(match.left.from, match.left.to)
  if (match.right)
    return {
      label: match.kind === 'incoming' ? name + ' mentions this page' : 'Also in ' + name,
      ...around(note, match.right),
      quote,
      note,
      link: true,
    }
  const line = readable(note.text)
    .split(/\r?\n/)
    .map((row) => plain(row).trim())
    .find(Boolean)
  if (!line) return
  const before = line.length > 130 ? line.slice(0, 126).replace(/\s+\S*$/, '') + '…' : line
  return { label: 'You mention ' + name, before, word: '', after: '', quote, note, link: true }
}

export function backlink(source: Note, notes: Note[]): Spark | undefined {
  const resolve = linkIndex(notes)
  for (const note of notes) {
    if (note.id === source.id || !eligible(note) || !note.text.includes('[')) continue
    const ref = references(note.text).find(
      (r) => resolve(r.value, note.path, r.kind)?.id === source.id,
    )
    if (!ref) continue
    const name = title(note.path)
    const span = { from: ref.start, to: ref.end }
    return { label: name + ' points here', ...around(note, span, title(source.path)), note }
  }
}

function sentences(text: string) {
  if (typeof Intl.Segmenter !== 'function') return text.split(/(?<=[.!?])\s+/)
  return [...new Intl.Segmenter(undefined, { granularity: 'sentence' }).segment(text)].map((s) =>
    s.segment.trim(),
  )
}

// Up to two remarks about the writing. The most particular ones win.
export function observe(note: Note): Spark[] {
  if (!eligible(note)) return []
  const lines = readable(note.text.slice(0, 60000)).split(/\r?\n/)
  if (!lines.some((row) => row.trim()))
    return [{ label: 'To begin', before: 'What did you notice today?', word: '', after: '' }]
  const found: Spark[] = []
  const quotes: string[] = []
  const prose: string[] = []
  const tasks: string[] = []
  for (const row of lines) {
    const task = /^\s*[-*+]\s+\[ \]\s+(.+)/.exec(row)
    if (task) tasks.push(plain(task[1]).trim())
    else if (/^\s*>/.test(row)) quotes.push(plain(row.replace(/^[\s>]+/, '')).trim())
    else if (row.trim() && !/^\s*(?:#|[-*+]\s|\d+[.)]\s|\[|.*\|)/.test(row))
      prose.push(...sentences(plain(row)))
  }
  const all = [...prose, ...quotes]
  const question = all.findLast((s) => s.endsWith('?') && words(s) > 3 && s.length < 180)
  if (question)
    found.push({
      label: 'A question left open',
      before: question,
      word: '',
      after: '',
      quote: question,
      act: 'Think it through',
      ask: 'Help me think through this question from my note: “' + question + '”',
    })
  const long = prose.find((s) => words(s) > 42)
  if (long) {
    const opening = long.split(/\s+/).slice(0, 7).join(' ')
    found.push({
      label: 'A long breath',
      before: '“' + opening + '…” runs to ',
      word: words(long) + ' words',
      after: '.',
      quote: opening,
      act: 'Make it shorter',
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
      act: 'Suggest headings',
      ask: 'Suggest a few plain headings for this note and where each one belongs.',
    })
  if (tasks.length)
    found.push({
      label: tasks.length === 1 ? 'One thing still open' : tasks.length + ' things still open',
      before: tasks[0],
      word: '',
      after: '',
      quote: tasks[0],
      act: 'Show on the page',
    })
  const thought = all.findLast((s) => s !== question && words(s) > 4 && s.length < 150)
  if (thought)
    found.push({
      label: 'Carry on from here',
      before: thought,
      word: '',
      after: '',
      quote: thought,
      act: 'Continue this thought',
      ask: 'Suggest three ways to continue from this line: “' + thought + '”',
    })
  return found.slice(0, 2)
}
