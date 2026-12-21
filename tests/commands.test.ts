import { describe, expect, it } from 'vitest'
import { makeNote } from '../src/core/model'
import { catalog, lookupCommands, matchCommands } from '../src/workspace/commands'

const note = makeNote('Writing/Current.md')
const state = {
  note,
  notes: [note],
  demo: false,
  desktop: false,
  graph: false,
  study: false,
  outline: false,
  source: false,
  focus: false,
  printing: false,
}
const commands = catalog(state)

describe('command search', () => {
  it('distinguishes short terms and searches multi-word intents in either order', () => {
    const ai = matchCommands(commands, 'AI')
    expect(ai).toHaveLength(7)
    expect(ai.every((action) => action.group === 'Ask AI')).toBe(true)
    for (const [query, target] of [
      ['gram fix', 'grammar'],
      ['make a quiz', 'quiz'],
      ['flash cards', 'flashcards'],
      ['grafO', 'graph'],
      ['crea nota', 'new'],
      ['crea nota ai', 'create'],
      ['zip', 'backup'],
      ['public link', 'share'],
      ['ask vault', 'recall'],
    ]) {
      expect(matchCommands(commands, query)[0]?.target, query).toBe(target)
    }
  })
  it('lists only available commands for the current page and platform', () => {
    const targets = (diff: Partial<Parameters<typeof catalog>[0]>) =>
      catalog({ ...state, ...diff }).map((c) => c.target)
    expect(targets({})).toContain('share')
    expect(targets({ desktop: true })).not.toContain('share')
    for (const id of ['sync', 'trash', 'backup', 'history', 'share', 'shared'])
      expect(targets({ demo: true })).not.toContain(id)
    for (const id of ['grammar', 'scan', 'favorite', 'share', 'focus', 'create', 'discover'])
      expect(targets({ note: undefined, notes: [] })).not.toContain(id)
    const tex = targets({ note: makeNote('Article.tex') })
    expect(tex).toContain('pdf')
    for (const id of ['source', 'scan', 'discover']) expect(tex).not.toContain(id)
  })
  it('opens the intended starter or personal template and ignores deleted files', () => {
    const pattern = makeNote('Templates/Food/Caffè.md')
    const deleted = makeNote('Templates/Espresso.md', '', { trashed: Date.now() })
    const personal = catalog({ ...state, notes: [note, pattern, deleted] })
    for (const [query, preset] of [
      ['new recipe', 'recipe-book'],
      ['ricetta', 'recipe-book'],
      ['new document', 'latex'],
      ['LATEX', 'latex'],
      ['caffe', pattern.id],
      ['food caffè', pattern.id],
    ]) {
      expect(matchCommands(personal, query)[0]?.preset, query).toBe(preset)
    }
    expect(matchCommands(personal, 'espresso')).toHaveLength(0)
  })
  it('keeps recommendations distinct from matches and limits painted results', () => {
    const { rows, count } = lookupCommands(commands, 'Fix grammar')
    expect(count).toBe(1)
    expect(rows[0].target).toBe('grammar')
    expect(rows.length).toBeGreaterThan(count)
    expect(new Set(rows.map((c) => c.target)).size).toBe(rows.length)
    expect(lookupCommands(commands, 'no matching intent')).toEqual({ rows: [], count: 0 })
    const notes = Array.from({ length: 94 }, (_, i) =>
      makeNote('Templates/Collection ' + i + '.md'),
    )
    const many = lookupCommands(catalog({ ...state, notes }), 'collection')
    expect(many.count).toBe(94)
    expect(many.rows).toHaveLength(60)
  })
})
