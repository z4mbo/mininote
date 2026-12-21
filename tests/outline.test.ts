import { describe, it, expect } from 'vitest'
import { makeNote } from '../src/core/model'
import { outlineIndex, quotation, sections } from '../src/core/outline'

describe('reading an outline', () => {
  it('uses textarea offsets, recognizes setext and ignores headings inside metadata and code', () => {
    const source = [
      '---',
      '# Title',
      '---',
      '~~~py',
      '# python',
      '~~~',
      '# First',
      '',
      'Plain *heading*',
      '===',
      '',
      '## The [[Journal/Title|small page]] ###',
      '    ## Not a header',
      '<!--',
      '## Comment',
      '-->',
      '%%',
      '## Blank',
      '%%',
    ]
    const rows = sections(makeNote('A.md', source.join('\r\n')))
    expect(rows.map((r) => [r.level, r.name])).toEqual([
      [1, 'First'],
      [1, 'Plain heading'],
      [2, 'The small page'],
    ])
    expect(rows.map((r) => source.join('\n').slice(r.at, r.at + r.length))).toEqual([
      source[6],
      source[8],
      source[11],
    ])
  })
  it('follows starred and short-title TeX sections without reading comments or listings', () => {
    const rows = sections(
      makeNote(
        'Paper.tex',
        [
          '% \\section{Notes}',
          '\\chapter*{The bridge}',
          '\\begin{verbatim}',
          '\\section{Ignore}',
          '\\end{verbatim}',
          '\\section[Short]{A \\textit{long} walk}',
          '\\subsection{Steps}',
        ].join('\r\n'),
      ),
    )
    expect(rows.map((r) => [r.level, r.name])).toEqual([
      [2, 'The bridge'],
      [3, 'A long walk'],
      [4, 'Steps'],
    ])
  })
  it('distinguishes directional links and their aliases, updates live targets, and skips private context', () => {
    const a = makeNote('Trips/A.md', 'Visit [[B|the park]]. [[B]]')
    const b = makeNote('Trips/B.md', '<!--quiet--> See [the bridge](A.md) before dawn.')
    const c = makeNote('Other/B.md', 'See [[A]].')
    const query = outlineIndex()
    const { incoming, outgoing } = query(a, [a, b, c])
    expect(incoming).toHaveLength(2)
    expect(outgoing.map((row) => row.page.id)).toEqual([b.id])
    const match = incoming.find((row) => row.page.id === b.id)!
    expect(quotation(b, match.link, a.path)).toEqual({
      before: 'See ',
      word: 'the bridge',
      after: ' before dawn.',
    })
    const update = { ...a, text: 'A different note.' }
    const next = query(update, [update, b, c])
    expect(next.incoming).toBe(incoming)
    expect(next.outgoing).toHaveLength(0)
    expect(query(a, [a, { ...b, text: 'No links.' }, c]).incoming).toHaveLength(1)
    const rename = { ...a, path: 'C.md' }
    expect(query(rename, [rename, b, c]).incoming).toHaveLength(0)
  })
})
