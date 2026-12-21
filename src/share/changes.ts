import { diffLines } from 'diff'

export type Edition = { title: string; markdown: string; cover?: string; coverY?: number }
export type Difference = {
  kind: 'title' | 'cover' | 'text'
  before: string
  after: string
  from: number
  to: number
}
export type ChangeSet = { before: Edition; after: Edition; changes: Difference[] }

export function sameCopy(a: Edition, b: Edition) {
  return a.title === b.title && a.markdown === b.markdown && sameArt(a, b)
}
function sameArt(a: Edition, b: Edition) {
  return a.cover === b.cover && (!a.cover || a.coverY === b.coverY)
}

// Differences always refer to the current public version. A fresh review
// starts with every private change excluded, including renamed pages.
// Only include the ranges a person selects. Never apply a partial diff
// after a timeout, even if a large file has thousands of changed lines.
export function compareCopies(before: Edition, after: Edition): ChangeSet {
  const changes: Difference[] = []
  if (before.title !== after.title)
    changes.push({ kind: 'title', before: before.title, after: after.title, from: 0, to: 0 })
  if (!sameArt(before, after))
    changes.push({
      kind: 'cover',
      before: before.cover ?? '',
      after: after.cover ?? '',
      from: 0,
      to: 0,
    })
  const result = { before, after, changes }
  if (before.markdown === after.markdown) return result
  const parts =
    before.markdown.length + after.markdown.length <= 380000
      ? diffLines(before.markdown, after.markdown, { timeout: 100, maxEditLength: 1600 })
      : undefined
  if (!parts || parts.length > 350) {
    changes.push({
      kind: 'text',
      before: before.markdown,
      after: after.markdown,
      from: 0,
      to: before.markdown.length,
    })
    return result
  }
  let offset = 0
  for (const part of parts) {
    const from = offset
    if (!part.added) offset += part.value.length
    if (!part.added && !part.removed) continue
    let row = changes.at(-1)
    if (!row || row.kind !== 'text' || row.to !== from) {
      row = { kind: 'text', before: '', after: '', from, to: from }
      changes.push(row)
    }
    if (part.removed) row.before += part.value
    if (part.added) row.after += part.value
    row.to = offset
  }
  return result
}

export function applyUpdates(
  { before, after, changes }: ChangeSet,
  included: ReadonlySet<number>,
): Edition {
  const result = { ...before }
  let offset = 0,
    markdown = ''
  for (const [index, row] of changes.entries()) {
    if (!included.has(index)) continue
    if (row.kind === 'title') result.title = after.title
    else if (row.kind === 'cover') {
      result.cover = after.cover
      result.coverY = after.coverY
    } else {
      markdown += before.markdown.slice(offset, row.from) + row.after
      offset = row.to
    }
  }
  result.markdown = markdown + before.markdown.slice(offset)
  return result
}
