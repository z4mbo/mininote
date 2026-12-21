import type { Note } from './model'
import { sections } from './outline'
import { wikiPath } from './links'
import { cleanTitle, keyForPath, title } from './paths'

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

function literalQuote(text: string) {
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

export function quotedText(markdown: string, target: string) {
  if (!markdown.startsWith('> ')) return ''
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n')
  const chunks: string[] = []
  for (const line of lines) {
    if (!/^>(?: |$)/.test(line)) break
    const literal = /^(`+) (.*\[\[.*) \1$/.exec(line.slice(2))
    chunks.push(literal?.[2] ?? line.slice(2).replace(/\\([\\[\]`*_$<>~|#%^+.)-])/g, '$1'))
  }
  if (lines[chunks.length] !== '' || !lines[chunks.length + 1]?.startsWith('— [[')) return ''
  const ref = /^— \[\[([^\]|]+)(?:\|[^\]]+)?\]\]$/.exec(lines[chunks.length + 1])
  return ref?.[1] === target ? chunks.join('\n').trim() : ''
}
