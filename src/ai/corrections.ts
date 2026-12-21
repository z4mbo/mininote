import { diffWordsWithSpace } from 'diff'
import { wordPattern } from '../core/markdown'
import type { Passage } from './passage'

export interface Edit extends Passage {
  before: string
  after: string
}
export type Proof = { original: string; changes: Edit[]; grouped: boolean }
const lf = (value: string) => value.replaceAll('\r\n', '\n')

// Keep source offsets in one immutable coordinate system. Rejecting an
// early change cannot shift a later one, including repeated identical words.
export function revised(proof: Proof, skipped: ReadonlySet<number>) {
  let out = '',
    cursor = 0
  for (const [i, change] of proof.changes.entries()) {
    if (skipped.has(i)) continue
    out += proof.original.slice(cursor, change.from) + change.after
    cursor = change.to
  }
  return out + proof.original.slice(cursor)
}
export function compare(before: string, after: string): Proof {
  const original = lf(before).trim(),
    draft = lf(after).trim()
  const combined: Proof = {
    original,
    changes: [{ from: 0, to: original.length, before: original, after: draft }],
    grouped: true,
  }
  const proof: Proof = { original, changes: [], grouped: false }
  if (original === draft) return proof
  if (original.length + draft.length > 130000) return combined
  const parts = diffWordsWithSpace(original, draft, { timeout: 140, maxEditLength: 1600 })
  if (!parts) return combined
  let offset = 0
  for (const part of parts) {
    const from = offset
    if (!part.added) offset += part.value.length
    if (!part.added && !part.removed) continue
    const prev = proof.changes.at(-1)
    if (prev && (prev.to === from || (from === prev.to + 1 && original[prev.to] === ' '))) {
      const gap = original.slice(prev.to, from)
      prev.to = offset
      prev.before += gap + (part.removed ? part.value : '')
      prev.after += gap + (part.added ? part.value : '')
    } else {
      proof.changes.push({
        from,
        to: offset,
        before: part.removed ? part.value : '',
        after: part.added ? part.value : '',
      })
      if (proof.changes.length > 128) return combined
    }
  }
  return revised(proof, new Set()) === draft ? proof : combined
}

export type Mark = { title: string; anchor?: string; occurrence?: { index: number; count: number } }
// Draw a mark only if we can identify its exact source occurrence. If Markdown
// hides another match the DOM count won't agree, so omit the mark entirely.
export function correctionMarks(source: string, passage: Passage, proof: Proof): Mark[] {
  if (proof.grouped || proof.changes.length > 48 || source.length > 160000) return []
  const text = lf(source)
  const part = lf(source.slice(passage.from, passage.to))
  const start = lf(source.slice(0, passage.from)).length + part.length - part.trimStart().length
  if (!text.startsWith(proof.original, start)) return []
  const map = new Map<string, number[]>()
  return proof.changes.map((edit) => {
    const title = edit.before.trim()
    if (!title || title.length > 96 || !/\p{L}/u.test(title)) return { title: '' }
    let matches = map.get(title)
    if (!matches) {
      matches = []
      for (const m of text.matchAll(wordPattern(title, true))) {
        if (matches.length > 250) break
        matches.push(m.index)
      }
      map.set(title, matches)
    }
    const index = matches.indexOf(start + edit.from + edit.before.indexOf(title))
    if (index < 0 || matches.length > 250) return { title: '' }
    return { title, occurrence: { index, count: matches.length } }
  })
}

// Show just enough context to tell two corrections apart. Cut only on a
// word boundary, never inside a character or into the next paragraph.
export function sentence(proof: Proof, edit: Edit) {
  const before = proof.original.slice(Math.max(0, edit.from - 90), edit.from)
  const after = proof.original.slice(edit.to, edit.to + 92)
  let left = before.split(/\n|(?<=[.!?])\s+/).at(-1) ?? ''
  let right = after.match(/^[^\n]*?(?:[.!?](?=\s|$)|$|\n)/)?.[0] ?? after.split('\n')[0]
  if (left.length > 59) left = '…' + left.slice(-59).replace(/^[^\s]*\s+/, '')
  if (right.length > 62) right = right.slice(0, 62).replace(/\s+\S*$/, '') + '…'
  return { left, right }
}
