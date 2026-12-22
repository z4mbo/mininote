import { linkIndex, references } from './links'
import { proseMask } from './markdown'
import { isTex, title } from './paths'
import type { Note } from './model'
import { fragment, plain } from './trails'

export type Section = { level: number; name: string; at: number; length: number }
const texLevels = [
  'part',
  'chapter',
  'section',
  'subsection',
  'subsubsection',
  'paragraph',
  'subparagraph',
]

// These offsets address the textarea, which normalizes line endings to LF.
// Keep the original file untouched, including a BOM and Windows line ends.
export function sections(note: Note): Section[] {
  const text = note.text.replace(/\r\n?/g, '\n')
  const rows: Section[] = []
  if (isTex(note.path)) {
    const masked = text.replace(
      /\\begin\{(verbatim\*?|lstlisting|minted)\}[\s\S]*?(?:\\end\{\1\}|$)|(?<!\\)%[^\n]*/g,
      (s) => s.replace(/[^\n]/g, ' '),
    )
    const heading =
      /^[ \t]*\\(part|chapter|(?:sub){0,2}section|(?:sub)?paragraph)\*?(?:\[[^\]\n]*\])?[ \t]*\{((?:[^{}\n]|\{[^{}\n]*\})+)\}/gm
    for (const m of masked.matchAll(heading)) {
      const name = m[2].replace(/\\(?:emph|text(?:bf|it|sc|rm))\{([^}]+)\}/g, '$1').trim()
      rows.push({ level: texLevels.indexOf(m[1]) + 1, name, at: m.index, length: m[0].length })
    }
  } else {
    const masked = proseMask(text)
    let previous: { line: string; at: number } | undefined
    for (const row of masked.matchAll(/^[^\n]+$/gm)) {
      const value = row[0]
      const raw = text.slice(row.index, row.index + value.length)
      const m = /^ {0,3}(#{1,6})[ \t]+/.exec(value)
      if (m) {
        const name = plain(raw.slice(m[0].length).replace(/[ \t]+#+[ \t]*$/, '')).trim()
        rows.push({
          level: m[1].length,
          name: name || 'Untitled heading',
          at: row.index,
          length: raw.length,
        })
        previous = undefined
        continue
      }
      const underline = /^ {0,3}(=+|-+)[ \t]*$/.exec(value)
      if (underline && previous && previous.at + previous.line.length + 1 === row.index) {
        rows.push({
          level: underline[1][0] === '=' ? 1 : 2,
          name: plain(previous.line).trim(),
          at: previous.at,
          length: previous.line.length,
        })
        previous = undefined
      } else
        previous = /^\s*(?:\0|>|[-+*] |#|$)/.test(value) ? undefined : { line: raw, at: row.index }
    }
  }
  return rows
}

type Reference = ReturnType<typeof references>[number]
export type Entry = { page: Note; link: Reference }
const cache = new WeakMap<Note, Reference[]>()
function links(note: Note) {
  const found = cache.get(note)
  if (found) return found
  const refs =
    isTex(note.path) || !note.text.includes('[')
      ? []
      : references(note.text).sort((a, b) => a.start - b.start)
  cache.set(note, refs)
  return refs
}

// The incoming edges do not change while editing this page's body. Rebuild
// them only on a rename, another file's edit or a change to the set of paths.
export function outlineIndex() {
  let previous: Note[] = []
  let key = '',
    path = ''
  let incoming: Entry[] = []
  let resolve: ReturnType<typeof linkIndex>
  function query(note: Note, notes: Note[]) {
    if (
      key !== note.id ||
      path !== note.path ||
      notes.length !== previous.length ||
      notes.some((n, i) => n !== previous[i] && (n.id !== key || previous[i].id !== key))
    ) {
      previous = notes
      key = note.id
      path = note.path
      resolve = linkIndex(notes)
      incoming = []
      for (const page of notes) {
        if (page.trashed || page.id === key) continue
        const link = links(page).find((r) => resolve(r.value, page.path, r.kind)?.id === key)
        if (link) incoming.push({ page, link })
      }
      incoming.sort(
        (a, b) => b.page.modified - a.page.modified || a.page.path.localeCompare(b.page.path),
      )
    }
    const outgoing: Entry[] = []
    const seen = new Set([key])
    for (const link of links(note)) {
      const page = resolve(link.value, note.path, link.kind)
      if (!page || seen.has(page.id)) continue
      seen.add(page.id)
      outgoing.push({ page, link })
    }
    return { incoming, outgoing }
  }
  return query
}

export function quotation(page: Note, link: Reference, fallback: string) {
  const raw = page.text.slice(link.start, link.end)
  const alias =
    link.kind === 'wiki' ? raw.slice(2, -2).split('|')[1] : raw.slice(1, raw.indexOf(']('))
  const visible = proseMask(page.text, true).replace(/\0/g, ' ')
  const quote = fragment(visible, link.start, link.end)
  return { ...quote, word: alias?.trim() || title(fallback) }
}
