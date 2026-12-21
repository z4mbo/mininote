import type { Note } from './model'
import { sections } from './outline'
import { linkIndex, wikiPath } from './links'
import { cleanTitle, isTex, keyForPath, title } from './paths'

export type PassageNote = {
  source: Note
  text: string
  from?: number
}

// An ordinary Markdown quote and wikilink are the entire record. The original
// page needs no block ID, hidden tag or rewrite to get back to a quotation.
export function quoteSection({ source, from }: PassageNote) {
  if (from == null) return ''
  const at = source.text.slice(0, from).replace(/\r\n?/g, '\n').length
  const headings = sections(source)
  const section = headings.findLast((s) => s.at <= at)
  if (!section || section.name.length > 150 || section.name === 'Untitled heading') return ''
  return headings.filter((s) => keyForPath(s.name) === keyForPath(section.name)).length === 1
    ? section.name
    : ''
}

export function quoteTitle(text: string) {
  const line = text
    .trim()
    .split('\n', 1)[0]
    .replace(/[#[\]_*`~]/g, '')
    .trim()
  const short = Array.from(line).slice(0, 55).join('')
  const trimWord =
    line.length > short.length && /\s/u.test(short.slice(18)) ? short.replace(/\s+\S*$/, '') : short
  return cleanTitle(trimWord.replace(/[.,!?;:]+$/, ''))
    .replace(/\s+/g, ' ')
    .trim()
}

export function literalQuote(text: string) {
  return text
    .replace(/\r\n?/g, '\n')
    .trim()
    .split('\n')
    .map((line) => {
      if (!line.trim()) return '>'
      // Markdown unescapes brackets before the editor looks for wikilinks.
      // Keep literal wiki syntax in one inline code span, even around backticks.
      if (line.includes('[[')) {
        let count = 1
        for (const match of line.matchAll(/`+/g)) count = Math.max(count, match[0].length + 1)
        const fence = '`'.repeat(count)
        return '> ' + fence + ' ' + line.trim() + ' ' + fence
      }
      // Treat selected syntax as text so the new note never activates an
      // image, wiki target, tag, embedded HTML, list, or equation by accident.
      const escaped = line
        .trim()
        .replace(/[\\[\]`*_$<>~|#%^]/g, '\\$&')
        .replace(/^([+-])(?=\s)/, '\\$1')
        .replace(/^(\d+)([.)])(?=\s)/, '$1\\$2')
      return '> ' + escaped
    })
    .join('\n')
}

export function quoteMarkdown(source: Note, text: string, section: string, thought: string) {
  const target = '/' + wikiPath(source.path) + (section ? '#' + encodeURIComponent(section) : '')
  const label = [title(source.path), section]
    .filter(Boolean)
    .join(' · ')
    .replace(/[\[\]|\\\r\n]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  const link = '— [[' + target + (label ? '|' + label : '') + ']]'
  return [literalQuote(text), link, thought.trim()].filter(Boolean).join('\n\n')
}

function parsePassage(markdown: string) {
  if (!/^\uFEFF?> /.test(markdown) || !markdown.includes('— [[')) return
  const lines = markdown
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
  const chunks: string[] = []
  for (const line of lines) {
    if (!/^>(?: |$)/.test(line)) break
    const literal = /^(`+) (.*\[\[.*) \1$/.exec(line.slice(2))
    chunks.push(literal?.[2] ?? line.slice(2).replace(/\\([\\[\]`*_$<>~|#%^+.)-])/g, '$1'))
  }
  if (lines[chunks.length] !== '' || !lines[chunks.length + 1]?.startsWith('— [[')) return
  const ref = /^— \[\[([^\]|]+)(?:\|[^\]]+)?\]\]$/.exec(lines[chunks.length + 1])
  const text = chunks.join('\n').trim()
  if (!ref || !text || !ref[1].trim()) return
  return {
    target: ref[1],
    text,
    thought: lines
      .slice(chunks.length + 2)
      .join('\n')
      .trim(),
  }
}

export function quotedText(markdown: string, target: string) {
  const match = parsePassage(markdown)
  return match?.target === target ? match.text : ''
}

// The index is derived from the files. Sync, history, renames and ZIP restores
// all use the same source of truth. No hidden database or cross-vault lookup.
type Excerpt = NonNullable<ReturnType<typeof parsePassage>>
export type SavedPassage = Excerpt & { note: Note; origin?: Note }
const excerpts = new WeakMap<Note, Excerpt | null>()
function entry(note: Note) {
  if (note.trashed || isTex(note.path)) return
  if (!excerpts.has(note)) excerpts.set(note, parsePassage(note.text) ?? null)
  return excerpts.get(note)
}
export function hasPassages(notes: Note[]) {
  return notes.some((n) => !!entry(n))
}
export function savedPassages(notes: Note[]) {
  const resolve = linkIndex(notes)
  const rows: SavedPassage[] = []
  for (const note of notes) {
    const data = entry(note)
    if (data) rows.push({ ...data, note, origin: resolve(data.target, note.path) })
  }
  return rows.sort(
    (a, b) => b.note.modified - a.note.modified || a.note.path.localeCompare(b.note.path),
  )
}
