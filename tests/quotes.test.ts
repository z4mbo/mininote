import { describe, it, expect } from 'vitest'
import { makeNote } from '../src/core/model'
import { graphData, linkIndex, references, renamedReferences } from '../src/core/links'
import { quoteMarkdown, quoteSection, quoteTitle, quotedText } from '../src/core/quotes'

describe('passages in ordinary Markdown', () => {
  it('points to an unambiguous heading and resolves duplicates by path', () => {
    const source = makeNote(
      'Library/Time #1.md',
      'A page\r\n\r\n## Light & shade\r\n\r\nOne sentence.',
    )
    const other = makeNote('Elsewhere/Time #1.md', '')
    const text = 'One sentence.'
    const section = quoteSection({ source, text, from: source.text.indexOf(text) })
    expect(section).toBe('Light & shade')
    const target = '/Library/Time %231#Light%20%26%20shade'
    const md = quoteMarkdown(source, text, section, 'My thought.')
    expect(md).toBe(
      '> One sentence.\n\n— [[' + target + '|Time #1 · Light & shade]]\n\nMy thought.',
    )
    expect(quotedText(md, target)).toBe(text)
    expect(quotedText(md, '/Library/Time %231')).toBe('')
    const saved = makeNote('Collected/One.md', md)
    expect(linkIndex([source, other])(target, saved.path)?.id).toBe(source.id)
    expect(graphData([other, source, saved]).edges).toHaveLength(1)
    const rename = renamedReferences([source, other, saved], source, 'Archives/Light.md')
    const changed = rename.get(saved.id)!
    expect(changed).toContain('#Light%20%26%20shade|Time #1 · Light & shade]]')
    expect(quotedText(changed, 'Archives/Light#Light%20%26%20shade')).toBe(text)
  })
  it('quotes syntax without silently creating other links or changing literal text', () => {
    const source = makeNote('Page.md', '')
    const words = [
      'See [[Private/Note]], ![[a.png]] and [site](page.md).',
      '`plus` [[example]] and ``code``',
      '#chapter $5 %% hidden %% <span>',
      '1. Item',
      '- next',
      '\\path and #tag',
      '',
      'end',
    ].join('\n')
    const md = quoteMarkdown(source, words, '', '')
    expect(references(md).map((r) => r.value)).toEqual(['/Page'])
    expect(quotedText(md, '/Page')).toBe(words)
    expect(quotedText(md.replaceAll('\n', '\r\n'), '/Page')).toBe(words)
    expect(quotedText(md, '/Missing')).toBe('')
    expect(quotedText('> No attribution\n\n[[/Page]]', '/Page')).toBe('')
  })
  it('avoids guessing a section, accepts TeX and handles long Unicode filenames', () => {
    const source = makeNote('Example.md', '## Same\n\nA\n\n## same\n\nB')
    expect(quoteSection({ source, text: 'B', from: source.text.length - 1 })).toBe('')
    expect(quoteSection({ source, text: 'A' })).toBe('')
    const tex = makeNote('Test.tex', '\\section{Night}\n\nStars')
    expect(quoteSection({ source: tex, text: 'Stars', from: tex.text.indexOf('Stars') })).toBe(
      'Night',
    )
    expect(quoteMarkdown(tex, 'Stars', 'Night', '')).toContain('[[/Test.tex#Night|Test · Night]]')
    expect(quoteTitle('Memory: a view?\nMore stuff')).toBe('Memory a view')
    expect(quoteTitle('🍵'.repeat(100))).toBe('🍵'.repeat(55))
  })
})
