import { describe, it, expect } from 'vitest'
import { makeNote } from '../src/core/model'
import { graphData, linkIndex, references, renamedReferences } from '../src/core/links'
import {
  savedPassages,
  hasPassages,
  quoteMarkdown,
  quoteSection,
  quoteTitle,
  quotedText,
} from '../src/core/quotes'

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

describe('passage collection from Markdown', () => {
  it('ignores TeX, ordinary quotes and deleted clips, including when a linked source is missing', () => {
    const text = 'The yellow leaves fell all night.'
    const source = makeNote('Journals/Autumn.md', text)
    const data = quoteMarkdown(source, text, 'Chapter one', 'A private observation.')
    const dead = makeNote('Deleted.md', data, { trashed: 125 })
    const wrong = makeNote('Article.tex', data)
    const prose = makeNote('Plain.md', '> A lovely line.\n\nSee [[Somewhere]].')
    expect(hasPassages([prose, dead, wrong])).toBe(false)
    const saved = makeNote('Catch.md', '\uFEFF' + data.replaceAll('\n', '\r\n'), { modified: 20 })
    const older = makeNote('First.md', data, { modified: 13 })
    const all = [prose, dead, older, wrong, saved]
    expect(savedPassages(all).map((row) => row.note.path)).toEqual(['Catch.md', 'First.md'])
    expect(savedPassages(all)[0]).toMatchObject({
      text,
      thought: 'A private observation.',
      origin: undefined,
    })
    expect(savedPassages([...all, source])[0].origin?.id).toBe(source.id)
    expect(savedPassages([...all, { ...source, trashed: 200 }])[0].origin).toBeUndefined()
    expect(savedPassages([{ ...saved, text: 'A different note' }])).toEqual([])
  })
  it('follows a renamed file rather than the old attribution label', () => {
    const src = makeNote('One/A.md', 'What I read')
    const clip = makeNote('Two/B.md', quoteMarkdown(src, src.text, '', 'My thought'))
    const update = renamedReferences([src, clip], src, 'Books/Spring.md')
    const [book] = savedPassages([
      { ...src, path: 'Books/Spring.md' },
      { ...clip, text: update.get(clip.id)! },
    ])
    expect(book.origin?.path).toBe('Books/Spring.md')
    expect(book.thought).toBe('My thought')
  })
})
