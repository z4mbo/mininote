import { describe, it, expect } from 'vitest'
import { makeNote } from '../src/core/model'
import { asRecipe } from '../src/cook/recipe'
import {
  patterns,
  formOf,
  instructionsFor,
  readFields,
  renderFields,
  withoutFields,
} from '../src/ai/pattern'
import { taskPrompt } from '../src/ai/tasks'

const now = new Date(2026, 1, 14, 17, 2)
const starter = (id: string) => formOf(patterns([]).find((p) => p.id === id)!)
const user = (text: string) => formOf({ id: 'mine', name: 'Drafts', text })
const data = (fields: Record<string, string>) => JSON.stringify({ title: 'Hands', fields })

describe('AI template drafts', () => {
  it('can fill each of the six starters with visible, labelled fields', () => {
    for (const pattern of patterns([])) {
      const form = formOf(pattern)
      expect(form.problem, pattern.name).toBeUndefined()
      expect(form.fields.length).toBeGreaterThan(1)
      const values = Object.fromEntries(form.fields.map((f) => [f.id, 'Example ' + f.name]))
      const { filled } = readFields(form, data(values), now)
      const body = renderFields(filled, 'Example', 'Drafts')
      expect(body).not.toContain('{{')
      for (const field of form.fields) expect(body).toContain('Example ' + field.name)
      expect(body).toContain('#')
    }
    expect(starter('study-notes').fields.map((f) => f.name)).toEqual([
      'Question',
      'Explain it from memory',
      'A worked example',
    ])
    expect(starter('book-notes').fields.map((f) => f.name)).toEqual([
      'Author',
      'A thought to keep',
      'A connection',
      'After the last page',
    ])
  })
  it('produces ordinary checklists and numbered steps that work in cooking mode', () => {
    const form = starter('recipe-book')
    expect(form.fields.map((f) => f.style)).toEqual(['line', 'line', 'checklist', 'steps'])
    const output = readFields(
      form,
      data({
        f1: '2',
        f2: '10 minutes',
        f3: '- 180 g pasta\n- [ ] 1 lemon',
        f4: '1. Boil for 9 minutes.\n2. Add lemon.',
      }),
      now,
    )
    const body = renderFields(output.filled, output.title, 'Recipes')
    expect(body).toContain('- [ ] 180 g pasta\n- [ ] 1 lemon')
    expect(body).toContain('1. Boil for 9 minutes.\n2. Add lemon.')
    expect(asRecipe(body)).toMatchObject({
      steps: ['Boil for 9 minutes.', 'Add lemon.'],
      summary: 'Serves 2 · 10 minutes',
      after: [],
    })
  })
  it('does not send template files, boilerplate, paths, tags, comments, code or local variables', () => {
    const pattern = makeNote(
      'Templates/PRIVATE_FOLDER/PRIVATE_NAME.md',
      [
        '---',
        'author: {{PRIVATE_NAME}}',
        '---',
        '# {{title}}',
        'By {{Author}}',
        'PRIVATE_TEXT {{date}} / {{folder}}',
        '## Idea',
        '',
        '## Written text',
        '- {{Author}}',
        '',
        '%% {{PRIVATE_COMMENT}} %%',
        '[[PRIVATE_LINK]]',
        '~~~md',
        '## PRIVATE_CODE',
        '{{PRIVATE_VARIABLE}}',
        '~~~',
        '#PRIVATE_TAG',
      ].join('\r\n'),
    )
    const form = formOf(patterns([pattern]).at(-1)!)
    expect(form.fields.map((f) => f.name)).toEqual(['Author', 'Idea'])
    const actual = taskPrompt(
      'create',
      'Selected material',
      'Make a note',
      5,
      instructionsFor(form),
    )
    expect(actual).not.toMatch(/PRIVATE_|folder|Templates\//)
    const { filled } = readFields(form, data({ f1: 'Kim', f2: 'Two lines\n{{folder}}' }), now)
    const text = renderFields(filled, 'My title', 'Garden')
    expect(text).toContain('PRIVATE_TEXT 2026-02-14 / Garden')
    expect(text).toContain('## Idea\r\n\r\nTwo lines\r\n{{folder}}')
    expect(text).toContain('# My title\r\nBy Kim')
    expect(text).toContain('- Kim')
    expect(text).toContain('{{PRIVATE_VARIABLE}}')
    expect(text).toContain('[[PRIVATE_LINK]]')
  })
  it('does not request unselected fields, or let a provider supply them', () => {
    const full = user('---  \nname: {{Hidden}}\n--- \n{{Name}}\n\n## Unlisted\n\n## Public\n')
    const form = withoutFields(full, new Set(['f2']))
    expect(instructionsFor(form)).not.toMatch(/Hidden|Unlisted/)
    expect(() => readFields(form, data({ f1: 'Ada', f2: 'forged', f3: 'Notes' }))).toThrow()
    const { filled } = readFields(form, data({ f1: 'Ada', f3: 'Notes' }))
    expect(renderFields(filled, 'Draft', '')).toContain('## Unlisted\n\n## Public\n\nNotes')
  })
  it('rejects mismatched, multiline, empty and oversized replies before saving', () => {
    const form = user('By {{Author}}')
    for (const res of [
      '{}',
      data({ f2: 'other' }),
      data({ f1: 'x', f2: 'more' }),
      data({ f1: '\n' }),
      data({ f1: 'line\n## Heading' }),
      data({ f1: '![x](https://example.com)' }),
      data({ f1: 'x'.repeat(540) }),
    ])
      expect(() => readFields(form, res)).toThrow()
    expect(user('## A\nPersonal text only').problem).toContain('blank heading')
    expect(user('{{date}}\n#tag').problem).toBeTruthy()
    expect(user('{{author}}'.repeat(101)).problem).toBeTruthy()
    expect(
      user(Array.from({ length: 25 }, (_, i) => '## Connection ' + i + '\n').join('')).problem,
    ).toBeTruthy()
  })
  it('lists only available Markdown templates and keeps duplicate titles distinct', () => {
    const personal = [
      makeNote('Templates/Old.md', '', { trashed: 1 }),
      makeNote('Templates/Thesis.tex'),
      makeNote('Not a template.md'),
      makeNote('Templates/Books/Reading.md'),
      makeNote('Templates/Papers/Reading.md'),
    ]
    const items = patterns(personal).slice(6)
    expect(items.map((item) => item.folder)).toEqual(['Templates/Books', 'Templates/Papers'])
    expect(items[0].id).not.toBe(items[1].id)
  })
})
