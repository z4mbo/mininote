import { describe, expect, it } from 'vitest'
import { makeNote } from '../src/core/model'
import { createElement, createRef } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { CommandResults } from '../src/workspace/CommandResults'
import { catalog, lookupCommands, matchCommands, verb } from '../src/workspace/commands'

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
    expect(lookupCommands(commands, 'no matching intent')).toEqual({
      rows: [],
      count: 0,
      sections: [],
    })
    const notes = Array.from({ length: 94 }, (_, i) =>
      makeNote('Templates/Collection ' + i + '.md'),
    )
    const many = lookupCommands(catalog({ ...state, notes }), 'collection')
    expect(many.count).toBe(94)
    expect(many.rows).toHaveLength(60)
  })
})

describe('the resting index', () => {
  const key = (c: { target: string; preset?: string }) => c.target + ':' + (c.preset ?? '')
  it('opens on writing and finding, with the note tools and AI further down', () => {
    const { rows, sections } = lookupCommands(commands, '')
    expect(rows.slice(0, 5).map((c) => c.target)).toEqual([
      'new',
      'search',
      'today',
      'library',
      'calendar',
    ])
    expect(rows[0].preset).toBeUndefined()
    expect(sections.map((s) => s.label)).toEqual([
      'Start',
      'This note',
      'Revisit',
      'Ask AI',
      'Templates',
      'Vault',
      'Mininote',
    ])
    const recipe = makeNote('Soup.md', '## Ingredients\n\n- 1 onion\n\n## Method\n\n1. Chop it.\n')
    const cooking = lookupCommands(catalog({ ...state, note: recipe }), '')
    expect(cooking.rows[0].target).toBe('new')
    expect(cooking.sections[1].rows[0].target).toBe('cook')
  })
  it('gives every command exactly one place, on every kind of page', () => {
    for (const diff of [
      {},
      { demo: true },
      { desktop: true },
      { note: undefined, notes: [] },
      { note: makeNote('Article.tex') },
    ]) {
      const all = catalog({ ...state, ...diff })
      const { rows, sections } = lookupCommands(all, '')
      expect(rows.map(key).sort()).toEqual(all.map(key).sort())
      expect(sections.flatMap((s) => s.rows)).toEqual(rows)
      expect(sections.every((s) => s.rows.length)).toBe(true)
    }
    expect(lookupCommands(commands, ' > ').sections[0].label).toBe('Start')
  })
  it('keeps built-in commands when a vault has many templates', () => {
    const notes = Array.from({ length: 94 }, (_, i) => makeNote('Templates/Form ' + i + '.md'))
    const { rows } = lookupCommands(catalog({ ...state, notes }), '')
    expect(rows).toHaveLength(60)
    const shown = new Set(rows.map(key))
    expect(commands.every((c) => shown.has(key(c)))).toBe(true)
  })
  it('separates ranked matches from related commands', () => {
    const { rows, count, sections } = lookupCommands(commands, 'Fix grammar')
    expect(sections.map((s) => s.label)).toEqual(['1 command', 'Related'])
    expect(sections[0].rows).toEqual(rows.slice(0, count))
    expect(sections[1].rows).toEqual(rows.slice(count))
  })
  it('names what Enter will do', () => {
    const of = (target: string, diff = {}) =>
      verb(catalog({ ...state, ...diff }).find((c) => c.target === target)!)
    expect(of('new')).toBe('Continue')
    expect(of('search')).toBe('Search')
    expect(of('export')).toBe('Download')
    expect(of('graph')).toBe('Open')
    expect(of('graph', { graph: true })).toBe('Close')
    expect(of('focus', { focus: true })).toBe('Leave')
    expect(of('favorite')).toBe('Add')
  })
})

describe('the command list', () => {
  function render(query: string, row = 0) {
    const { rows, sections } = lookupCommands(commands, query)
    const html = renderToStaticMarkup(
      createElement(CommandResults, {
        list: createRef<HTMLDivElement>(),
        sections,
        current: rows[row],
        row,
        setIndex() {},
        choose() {},
        query,
        note,
        vault: 'Personal',
      }),
    )
    const options = [...html.matchAll(/<button[^>]*role="option"[^>]*>.*?<\/button>/gs)].map(
      (m) => ({
        id: /\bid="([^"]+)"/.exec(m[0])![1],
        selected: m[0].includes('aria-selected="true"'),
        label: /<strong>(.*?)<\/strong>/.exec(m[0])![1].replaceAll('&amp;', '&'),
      }),
    )
    return { html, rows, options }
  }
  it('numbers options straight through the headings, in the order Enter uses', () => {
    for (const query of ['', 'Fix grammar', 'AI']) {
      const total = lookupCommands(commands, query).rows.length
      for (const row of [0, 1, total - 1]) {
        const { rows, options } = render(query, row)
        expect(options.map((o) => o.id)).toEqual(rows.map((_, i) => 'result-' + i))
        expect(options.map((o) => o.label)).toEqual(rows.map((c) => c.label))
        expect(options.flatMap((o, i) => (o.selected ? [i] : []))).toEqual([row])
      }
    }
  })
  it('labels each group once and says which note its tools change', () => {
    const { html } = render('')
    const labels = [...html.matchAll(/role="group" aria-labelledby="([^"]+)"/g)].map((m) => m[1])
    expect(labels).toHaveLength(7)
    for (const id of labels) expect(html.split(' id="' + id + '"')).toHaveLength(2)
    expect(html).toContain('This note<small>Current</small>')
    expect(html).toContain('<b>Continue</b><i>Personal</i>')
    const outline = lookupCommands(commands, '').rows.findIndex((c) => c.target === 'outline')
    expect(render('', outline).html).toContain('<b>Open</b><i>Current</i>')
    expect(html).not.toContain('<img')
  })
  it('offers a text search as the only option when nothing matches', () => {
    const { html, options } = render('blue morning clouds')
    expect(options).toEqual([
      { id: 'result-0', selected: true, label: 'Find “blue morning clouds” in notes' },
    ])
    expect(html).toContain('Look up this phrase in Personal instead.')
    expect(html).toContain('<b>Search</b>')
  })
})
