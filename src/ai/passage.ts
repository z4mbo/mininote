import { phraseMask } from '../core/markdown'

export type Passage = { from: number; to: number }
const lf = (value: string) => value.replaceAll('\r\n', '\n')

// The textarea and ProseMirror expose LF offsets. Files may retain CRLF.
// Only map repeated selections when the editor and source agree on how many
// occurrences exist. A hidden alias or markup must not silently change a target.
export function locate(
  source: string,
  selection: string,
  position?: { before: string; all: string },
): Passage | null {
  if (!selection) return null
  const body = lf(source),
    term = lf(selection)
  let start = body.indexOf(term)
  if (start < 0) return null
  if (body.lastIndexOf(term) !== start) {
    if (!position) return null
    const rendered = lf(position.all),
      before = lf(position.before)
    const target = rendered.startsWith(before) ? rendered.indexOf(term, before.length) : -1
    if (target < 0 || rendered.slice(before.length, target).trim()) return null
    if (rendered === body) start = target
    else {
      let ordinal = 0,
        matched = -1,
        cursor = 0
      while (true) {
        const index = rendered.indexOf(term, cursor)
        if (index < 0) break
        if (index === target) matched = ordinal
        ordinal++
        cursor = index + 1
      }
      if (matched < 0) return null
      cursor = 0
      let count = 0
      while (true) {
        const index = body.indexOf(term, cursor)
        if (index < 0) break
        if (count === matched) start = index
        count++
        cursor = index + 1
      }
      if (count !== ordinal) return null
    }
  }
  if (source === body) return { from: start, to: start + term.length }
  let from = -1,
    to = -1
  for (let i = 0, offset = 0; i <= source.length; i++, offset++) {
    if (offset === start) from = i
    if (offset === start + term.length) {
      to = i
      break
    }
    if (source[i] === '\r' && source[i + 1] === '\n') i++
  }
  return from < 0 || to < 0 ? null : { from, to }
}

export function asRevision(source: string, range: Passage, draft: string) {
  const part = source.slice(range.from, range.to)
  const start = part.match(/^\s*/)?.[0] ?? ''
  const end = part.match(/\s*$/)?.[0] ?? ''
  const body = lf(draft.trim())
  const revision = source.includes('\r\n') ? body.replaceAll('\n', '\r\n') : body
  return source.slice(0, range.from) + start + revision + end + source.slice(range.to)
}

export function changesSyntax(before: string, after: string) {
  const protectedText = (text: string) => {
    const mask = phraseMask(text)
    return [...mask.matchAll(/\0+/g)]
      .map((m) => text.slice(m.index, m.index + m[0].length).trim())
      .filter(Boolean)
  }
  const a = protectedText(before)
  const b = protectedText(after)
  return a.length !== b.length || a.some((line, i) => line !== b[i])
}
