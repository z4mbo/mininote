import { describe, it, expect } from 'vitest'
import { compareCopies, applyUpdates, sameCopy } from '../src/share/changes'

describe('reviewing an update to a public page', () => {
  const before = {
    title: 'Travel journal',
    markdown: 'A walk.\n\nThe river\n\nOur route.\n',
    cover: 'spring',
    coverY: 31,
  }
  const after = {
    title: 'Journal 2026',
    markdown: 'My address\n\nThe river\n\nThe changed route.\n',
    cover: 'summer',
    coverY: 50,
  }
  it('keeps the existing title, artwork and redactions unless a change was chosen', () => {
    const set = compareCopies(before, after)
    expect(set.changes.map((c) => c.kind)).toEqual(['title', 'cover', 'text', 'text'])
    expect(applyUpdates(set, new Set())).toEqual(before)
    expect(applyUpdates(set, new Set([3]))).toEqual({
      ...before,
      markdown: 'A walk.\n\nThe river\n\nThe changed route.\n',
    })
    expect(applyUpdates(set, new Set([0, 1, 2, 3]))).toEqual(after)
  })
  it('handles additions, deletions, blank lines, windows line endings and repeated paragraphs', () => {
    const inputs = [
      '',
      'a',
      '\n',
      '\n\n',
      'a\n\nb\nc\n',
      'a\r\nb\r\n',
      'a\r\n\r\n',
      '日記\n🌱\n日記\n',
      'ab\n\nab\nab\n\nab',
    ]
    for (const a of inputs)
      for (const b of inputs) {
        const c = compareCopies({ ...before, markdown: a }, { ...after, markdown: b })
        expect(applyUpdates(c, new Set(c.changes.map((_, i) => i)))).toEqual({
          ...after,
          markdown: b,
        })
        expect(applyUpdates(c, new Set())).toEqual({ ...before, markdown: a })
      }
  })
  it('a change in cover positioning can be reviewed separately and empty cover positions are ignored', () => {
    const shifted = { ...before, coverY: 45 }
    expect(sameCopy(before, shifted)).toBe(false)
    expect(sameCopy({ ...before, cover: undefined }, { ...shifted, cover: undefined })).toBe(true)
    const c = compareCopies(before, shifted)
    expect(c.changes.map((d) => d.kind)).toEqual(['cover'])
    expect(applyUpdates(c, new Set([0]))).toEqual(shifted)
  })
  it('keeps very large edits intact as one opt-in change', () => {
    const a = { ...before, markdown: 'a\n'.repeat(100000) },
      b = { ...before, markdown: 'b\n'.repeat(100000) }
    const c = compareCopies(a, b)
    expect(c.changes).toHaveLength(1)
    expect(applyUpdates(c, new Set())).toEqual(a)
    expect(applyUpdates(c, new Set([0]))).toEqual(b)
  })
})
