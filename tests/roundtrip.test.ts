import type { Editor } from '@tiptap/core'
import { Marked } from 'marked'
import { describe, expect, it } from 'vitest'
import { MarkdownManager } from '@tiptap/markdown'
import { editorExtensions, sourceRecommended, unpack } from '../src/editor/extensions'
import { sourceWriter } from '../src/editor/preserve'

const manager = new MarkdownManager({
  marked: new Marked() as never,
  extensions: editorExtensions(),
})
type Json = ReturnType<typeof manager.parse>
const outline = (node: Json): string =>
  node.text ??
  node.type +
    (node.attrs?.language ? ':' + node.attrs.language : '') +
    '(' +
    (node.content ?? []).map(outline).join(node.content?.[0]?.text ? '' : ' ') +
    ')'

/** Change a note as the editor does, and return the file with what it reopens as. */
function edit(file: string, change: (blocks: Json[]) => void) {
  const doc = manager.parse(unpack(file).content)
  const write = sourceWriter(
    { markdown: manager, getMarkdown: () => manager.serialize(doc) } as unknown as Editor,
    file,
  )
  expect(write(manager.serialize(doc)), 'opening a note').toBe(file)
  const next = structuredClone(doc)
  change(next.content!)
  const text = write(manager.serialize(next))
  expect(outline(manager.parse(unpack(text).content)), text).toBe(outline(next))
  return text
}
const paragraph = (text = ''): Json => ({
  type: 'paragraph',
  content: text ? [{ type: 'text', text }] : [],
})
const type = (blocks: Json[]) => {
  blocks[0].content![0].text += '!'
}

describe('a note after an edit', () => {
  it.each([
    ['nested fences', '````md\n```js\nlet a\n```\n````\n\n- [ ] task\n\nafter'],
    ['tildes around backticks', '~~~\n```\ncode\n~~~\n\nafter'],
    ['info strings', '```js title="a b" {1,3}\ncode\n```\n\n~~~a`b\ncode\n~~~'],
    ['code ending in backticks', '````\na\n```\n````\n\n```\nb``\n```'],
    ['several blank lines', 'a\n\n\n\n\n\n\n\nb\n\n\nc\n\n\n\n\n'],
    ['blank lines in a list', '- a\n\n\n\n\n\n  b\n- c\n\n\n\n\n\n1. d\n2. e'],
    ['blank lines around tasks', 'a\n\n\n\n- [ ] b\n\n\n\n  c\n- [ ] d\n\n\n\n\n\ne'],
    [
      'blank lines in quotes and callouts',
      '> a\n>\n>\n>\n>\n>\n> b\n\n>\n\n> [!tip] c\n>\n>\n>\n> d',
    ],
    ['a table', '|a|b|\n|-|:-:|\n| | x |\n\n\n\n\n\n|c|\n|-|\n|d|'],
    ['lists apart', '* a\n* b\n\n- c\n\n1) d\n\n1. e\n\n- f\n- [ ] g\n- h'],
    ['empty items', '- a\n\n  -\n  - b\n-\n- c'],
    ['an indented fence', 'a\n\n  ```\n  code\n  ```\n\nb\n\n- c\n\n   ```\n   d\n   ```'],
    [
      'blocks in a numbered step',
      '1. a\n\n   ```sh\n   b\n   ```\n2. c\n   - d\n\n   e\n3. [ ] f _g_',
    ],
    ['an empty numbered item', '1) a\n2)\n3) b\n\n1.\n2. c\n\n__d__'],
    ['text after a nested list', '- a\n  1. b\n\n  c\n- d\n  - [ ] e\n\n    f'],
    ['escaped line starts', '\\# a\n\n1986\\. b\n\n\\- c'],
    ['brackets in code', '```\n/\\[\\[(.+?)\\]\\]/\n```\n\n`\\[\\[a\\]\\]` [[b]]'],
    ['blank lines from earlier versions', 'a\n\n\n\n&nbsp;\n\n&nbsp;\n\nb'],
  ])('keeps %s and reopens the same', (_, text) => {
    for (const eol of ['\n', '\r\n']) {
      const rest = ('\n\n\n' + text).replaceAll('\n', eol)
      expect(edit('First' + rest, type)).toBe('First!' + rest)
      // Rewriting every block must not change what it says.
      const doc = manager.parse(text)
      expect(outline(manager.parse(manager.serialize(doc)))).toBe(outline(doc))
    }
  })

  it('saves blank lines as blank lines', () => {
    const add = (at: number, ...blocks: Json[]) =>
      edit('a\n\nb\n', (b) => b.splice(at, 0, ...blocks))
    expect(add(1, paragraph())).toBe('a\n\n\n\nb\n')
    expect(add(1, paragraph(), paragraph(), paragraph())).toBe('a\n\n\n\n\n\n\n\nb\n')
    expect(add(2, paragraph(), paragraph('c'))).toBe('a\n\nb\n\n\n\nc\n')
    expect(add(0, paragraph())).toBe('\n\na\n\nb\n')
    expect(edit('a\n\n\n\n&nbsp;\n\nb', (b) => b.splice(1, 1))).toBe('a\n\n\n\nb')
    expect(edit('a\n', (b) => b.splice(0, 1))).toBe('')
    expect(edit('', (b) => b.push(paragraph('a')))).toBe('a')
  })

  it('keeps two lists apart whatever markers the file uses', () => {
    const list = (text: string): Json => ({
      type: 'bulletList',
      content: [{ type: 'listItem', content: [paragraph(text)] }],
    })
    const gap = (blocks: Json[]) => blocks.push(paragraph(), list('b'))
    expect(edit('- a', gap)).toBe('- a\n\n\n\n* b')
    expect(edit('* a', gap)).toBe('* a\n\n\n\n- b')
  })

  it('leaves the rest of the note alone while its last item is empty', () => {
    const item: Json = { type: 'listItem', content: [paragraph()] }
    const file = '* a _b_\n\n__c__\n\n- d\n  - e'
    const text = edit(file, (b) => b[2].content![0].content![1].content!.push(item))
    expect(text.trimEnd()).toBe(file + '\n  -')
  })

  it('writes plain characters as they were typed', () => {
    for (const text of [
      'R&D -> snake_case, 5 * 3 < ~20 [draft] in C:\\Users',
      'https://example.com/a_b?c=1&d=2 and [[R&D notes]] <3',
    ])
      expect(edit('First', (b) => b.push(paragraph(text)))).toBe('First\n\n' + text)
    // What would be read as Markdown stays escaped, and reads the same.
    for (const text of ['> a', '* a', '*a* _b_ ~~c~~', '<b>', '&amp;', '[a](b)', '[x] a', '[^1]'])
      expect(edit('First', (b) => b.push(paragraph(text)))).toMatch(/[\\&]/)
    // Code keeps what it holds.
    for (const code of ['`&amp; \\_`', '\\[`a\\]`'])
      expect(manager.serialize(manager.parse(code + ' & a\\_b'))).toBe(code + ' & a_b')
  })

  it('saves a huge pasted line at once', () => {
    for (const bit of ['~a ', '`a ', '<a ', '* a ', '&gt; ', 'a_b '])
      for (const size of [19000, 200000]) {
        const text = '[[b]] ' + bit.repeat(size / bit.length)
        const start = performance.now()
        const saved = manager.serialize({ type: 'doc', content: [paragraph(text)] })
        expect(performance.now() - start, bit + size).toBeLessThan(2000)
        expect(saved.startsWith('[[b]] ')).toBe(true)
      }
  })

  it('never opens front matter with a rule', () => {
    expect(edit('***\n\na\n\n---\n\nb\n', (b) => b.splice(1, 0, paragraph()))).toMatch(/^\*\*\*\n/)
    expect(manager.serialize(manager.parse('***\n\na\n\n---'))).toBe('***\n\na\n\n---')
  })

  it('sees HTML after a fence that holds fences', () => {
    const fence = '````md\n```html\n<b>\n```\n````\n'
    expect(sourceRecommended(fence)).toBe(false)
    expect(sourceRecommended(fence + '\n<div>x</div>\n\n```\ncode\n```\n')).toBe(true)
  })
})
