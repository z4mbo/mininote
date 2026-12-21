import { describe, expect, it } from 'vitest'
import { makeNote, noteFromFile, dirty } from '../src/core/model'
import {
  linkIndex,
  graphData,
  linkTargets,
  localTags,
  renamedReferences,
  wikiPath,
} from '../src/core/links'
import { indentedCode, phraseMask, proseMask, wordPattern } from '../src/core/markdown'
import {
  availablePath,
  validatePath,
  assertText,
  MAX_NOTE_BYTES,
  foldersOf,
} from '../src/core/paths'
import { fillTemplate, templateFields, beginArticle } from '../src/core/templates'
import { parseQuery, searchNotes, organize, tagsOf } from '../src/core/search'
import { reconcile } from '../src/core/reconcile'
import { Notebook } from '../src/core/store'

const note = makeNote
const file = (text: string, path = 'Test.md') => ({ path, text, modified: 1234 })
const nested = note(
  'Recipes/Està/Tea cakes.md',
  'A white sponge with citrus.\n#Food/fruit #chè\n- [ ] Buy three lemons',
  { favorite: true },
)
const root = note('Tea.md', 'Put on the kettle. #drinks\n\n- [x] Get milk.')
const tex = note('Work/Camera.tex', '\\begin{document}\nA white object.\n\\end{document}')
const training = [nested, root, tex, note('old.md', 'secrets #food', { trashed: 123 })]

describe('portable filenames and folders', () => {
  it.each([
    '../x.md',
    '/x.md',
    '\\share\\x.md',
    'c:/Windows/test.md',
    '.config/a.md',
    'Résumé.txt',
    'a/b/.c.md',
    'c/CON.md',
    'LPT1.md',
    'AUX.tex',
    'food. /cake.md',
    'a\0b.md',
    'a.md/',
    'X//y.md',
    'a/'.repeat(24) + 'f.md',
  ])('rejects %s', (path) => {
    expect(() => validatePath(path)).toThrow()
  })
  it('handles composed names, nested folders and TeX suffixes', () => {
    expect(availablePath('', 'École.md', ['E\u0301COLE.md', 'école 2.md'])).toBe('École 3.md')
    expect(availablePath('Papers', 'A.tex', ['Papers/a.tex'])).toBe('Papers/A 2.tex')
    expect(foldersOf(['Food/book/index.md', 'Food/2026.md', 'p.md'])).toEqual(['Food', 'Food/book'])
  })
  it('measures bytes instead of UTF-16 code units', () => {
    expect(() => assertText('🍋'.repeat(MAX_NOTE_BYTES / 4))).not.toThrow()
    expect(() => assertText('🍋'.repeat(MAX_NOTE_BYTES / 4) + '!')).toThrow()
    expect(() => assertText('one\0two')).toThrow()
  })
})
describe('search and navigation', () => {
  const results = (q: string) => searchNotes(training, q).map((m) => m.note.path)
  it('matches quoted phrases and ignores case in accented names', () => {
    expect(results('"A white" ext:md')).toEqual([nested.path])
    expect(results('"white citrus"')).toEqual([])
    expect(results('in:"Recipes/ESTÀ" #chè')).toEqual([nested.path])
    expect(results('in:Recipes #Food')).toEqual([nested.path])
    expect(results('is:starred has:todo')).toEqual([nested.path])
    expect(results('in:/')).toEqual([root.path])
    expect(results('ext:tex')).toEqual([tex.path])
  })
  it('places exact titles before prefixes and bodies and excludes trash', () => {
    expect(results('tea')).toEqual([root.path, nested.path])
    expect(results('secrets')).toEqual([])
    expect(parseQuery('"#drinks"').tags).toHaveLength(0)
    expect(parseQuery('"a phrase').words).toEqual(['a phrase'])
    expect(results('#foo')).toEqual([])
  })
  it('finds unfinished work and real tags in prose only', () => {
    const n = note('tasks.md', '~~~\n- [ ] not a task\n#wrong\n~~~\n#right')
    expect(tagsOf(n)).toEqual(['right'])
    expect(searchNotes([n], 'has:todo')).toEqual([])
  })
  it('counts descendants in folders and orders files numerically', () => {
    const index = organize([...training, note('Tea 10.md'), note('Tea 2.md')], ['Next/week'])
    expect(index.get('Recipes')?.count).toBe(1)
    expect(index.get('Next')?.folders).toEqual(['Next/week'])
    expect(index.get('')?.count).toBe(5)
    expect(index.get('')?.files.map((n) => n.path)).toEqual(['Tea.md', 'Tea 2.md', 'Tea 10.md'])
  })
})

describe('Markdown and links', () => {
  it('retains exact offsets of unicode text through frontmatter, code, math and comments', () => {
    const input = [
      '\uFEFF---',
      'date: [[secret]]',
      '---',
      '~~~python',
      '[[code]] #ignore',
      '~~~',
      '    [[indented]]',
      '\x60[[example]]\x60 $[[math]]$',
      '$$',
      '[[formula]]',
      '$$',
      '<!-- [[html]] --> %% [[private]] %%',
      '🌻 See [[Flower#Latin|name]] and [a file](a.md). #biology/花',
    ].join('\r\n')
    const mask = proseMask(input)
    expect(mask).toHaveLength(input.length)
    expect(mask.indexOf('🌻')).toBe(input.indexOf('🌻'))
    expect(linkTargets(input)).toEqual(['Flower', 'a.md'])
    expect(localTags(input)).toEqual(['biology/花'])
    expect(phraseMask(input)).not.toContain('Flower')
  })
  it('differentiates Obsidian numbered sublists from code and retains the original offsets', () => {
    const input =
      '- First\r\n    1. [[Water]]\r\n    2. #garden\r\n- Second\r\n    1. [[Sun]]\r\n\r\nParagraph\r\n\r\n    1. [[code]]'
    expect([...indentedCode(input)]).toEqual([
      { at: input.indexOf('    1. [[code]]'), value: '    1. [[code]]' },
    ])
    expect(linkTargets(input)).toEqual(['Water', 'Sun'])
    expect(localTags(input)).toEqual(['garden'])
    expect(proseMask(input).length).toBe(input.length)
  })
  it('omits unfinished private sections and the entire target of a link with parentheses', () => {
    for (const start of ['%%', '<!--', '$$\r\n']) {
      const value = 'text\r\n' + start + 'hidden [[X]] #test'
      expect(linkTargets(value)).toEqual([])
      expect(phraseMask(value)).not.toContain('hidden')
    }
    const input = 'Go to [article](https://example.test/entry_(film)_extra) next.'
    expect(phraseMask(input).replaceAll('\0', '')).toBe('Go to  next.')
  })
  it('does not follow images, escaped brackets or external links', () => {
    expect(
      linkTargets('![[a.png]] ![t](img.md) [read](https://site.test/a.md) \\[[plain]] [[real]]'),
    ).toEqual(['real'])
  })
  it('resolves unambiguous relative, root and encoded paths', () => {
    const a = note('A/Field notes.md'),
      b = note('B/Field notes.md'),
      c = note('D/Cost #1 [2026] 5%.md')
    const resolve = linkIndex([a, b, c])
    expect(resolve('Field notes')).toBeUndefined()
    expect(resolve('Field notes', 'A/Sunrise.md')).toEqual(a)
    expect(resolve('../B/Field%20notes.md#1', 'A/Dawn.md')).toEqual(b)
    expect(resolve('/A/Field notes', 'B/Tea.md')).toEqual(a)
    expect(resolve(wikiPath(c.path))).toEqual(c)
    expect(resolve('#heading', a.path)).toEqual(a)
  })
  it('keeps escaped wiki aliases in table cells connected through a rename', () => {
    const row = '| [[Kitchen\\|Book]] | a \\| b |'
    const a = note('Index.md', '| Name | Info |\n| --- | --- |\n' + row)
    const b = note('Kitchen.md')
    expect(linkTargets(a.text)).toEqual(['Kitchen'])
    expect(linkIndex([a, b])('Kitchen\\|Book')).toBe(b)
    expect(renamedReferences([a, b], b, 'Shelf/Recipe.md').get(a.id)).toContain(
      '| [[Recipe\\|Book]] | a \\| b |',
    )
  })
  it('updates relative and aliased links, leaving code, labels and headings intact', () => {
    const a = note(
      'Log/Entry.md',
      '[[Tea#Taste|flavor]] and [brew](../Tea.md#Brewing "today").\n\x60[[Tea]]\x60',
    )
    const b = note('Tea.md', '[log](Log/Entry.md)')
    const changed = renamedReferences([a, b], b, 'Drinks/Green tea.md')
    expect(changed.get(a.id)).toBe(
      '[[Green tea#Taste|flavor]] and [brew](../Drinks/Green%20tea.md#Brewing "today").\n\x60[[Tea]]\x60',
    )
    expect(changed.get(b.id)).toBe('[log](../Log/Entry.md)')
  })
  it('distinguishes whole accented words and literal punctuation', () => {
    expect('amè amare È amèlia'.match(wordPattern('amè', true))).toEqual(['amè'])
    expect(wordPattern('C++').test('Learn C++ this week.')).toBe(true)
  })
  it('keeps one undirected edge for reciprocal, repeated links', () => {
    const a = note('Alpha.md', '[[Beta]] [[Beta]] [[Alpha]] [[Missing]] #tag'),
      b = note('Beta.md', '[[Alpha]] #Tag')
    const g = graphData([a, b, note('Missing.md', '', { trashed: 5 })])
    expect(g.edges).toHaveLength(1)
    expect(g.neighbors.get(a.id)).toEqual(new Set([b.id]))
    expect(g.tags.get('tag')).toEqual([a.id, b.id])
  })
})
describe('templates and drafts', () => {
  it('resolves local dates and user fields without treating values as replacements', () => {
    const body =
      '{{title}} | {{ DATE }} {{time}} {{Year}} | {{folder}} | {{chef}} | {{chef}} | {{missing}}'
    expect(templateFields(body)).toEqual(['chef', 'missing'])
    expect(fillTemplate(body, 'Pie', 'Food', { chef: '$&' }, new Date(2026, 1, 7, 9, 3))).toBe(
      'Pie | 2026-02-07 09:03 2026 | Food | $& | $& | {{missing}}',
    )
    expect(beginArticle('Music & $5 #1')).toContain('\\title{Music \\& \\$5 \\#1}')
  })
  it('refuses stale AI replies and path collisions as an atomic change', () => {
    const book = Notebook.preview()
    const first = book.state().notes[0]
    const before = book.state().notes.length
    book.edit(first.id, 'Changed')
    expect(() => book.applyDraft(first, 'Other', [note('New.md')])).toThrow('changed')
    const live = book.state().notes[0]
    expect(() => book.applyDraft(live, 'Other', [note(first.path)])).toThrow('name')
    expect(book.state().notes.length).toBe(before)
    expect(book.state().notes[0].text).toBe('Changed')
  })
})

describe('disk reconciliation', () => {
  it('does not hide a missing file during a partial scan', () => {
    const n = noteFromFile(file('saved'))
    expect(reconcile([n], [], 1).notes[0]).toBe(n)
    expect(reconcile([n], []).notes[0].trashed).toBeGreaterThan(0)
  })
  it('keeps both versions of an externally edited note', () => {
    const local = { ...noteFromFile(file('before')), text: 'local' }
    const result = reconcile([local], [file('external')])
    expect(result.conflicts).toBe(1)
    expect(result.notes.map((n) => [n.text, n.path, dirty(n)])).toEqual([
      ['local', 'Test (local copy).md', true],
      ['external', 'Test.md', false],
    ])
  })
  it('protects an external file created during a move', () => {
    const local = { ...noteFromFile(file('before')), path: 'New.md' }
    const result = reconcile([local], [file('before'), file('external', 'New.md')])
    expect(result.conflicts).toBe(1)
    expect(result.notes.map((n) => n.path)).toEqual(['New (local copy).md', 'New.md'])
    expect(local.path).toBe('New.md')
  })
})
