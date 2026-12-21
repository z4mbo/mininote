import { describe, it, expect } from 'vitest'
import { makeNote } from '../src/core/model'
import { starterNotes } from '../src/core/starter'
import { localTerms, linkPlan, connectionIndex, parseOutput } from '../src/ai/tasks'
import { linkIndex, references } from '../src/core/links'

describe('offline topic selection', () => {
  it('finds the names in a travel checklist without giving the user fillers or file paths', () => {
    const notes = starterNotes()
    const result = localTerms(notes[0].text, '', notes, notes[0])
    expect(result.map((t) => t.title).sort()).toEqual(
      ['Fushimi Inari', 'Philosopher’s Path', 'Hōnen-in', 'Portra 400'].sort(),
    )
    expect(result.every((t) => t.body.startsWith('> '))).toBe(true)
  })
  it('keeps Italian definitions, compounds, mixed case and short acronyms', () => {
    const it =
      'La fotosintesi è il processo che genera zuccheri. I cloroplasti sono gli organelli della cellula. La **clorofilla** è un pigmento verde.'
    expect(localTerms(it).map((t) => t.title)).toEqual(['Fotosintesi', 'Cloroplasti', 'Clorofilla'])
    expect(
      localTerms('We crossed the Ponte di Rialto after sunrise.').map((t) => t.title),
    ).toContain('Ponte di Rialto')
    expect(localTerms('An iPhone runs a local AI model.').map((t) => t.title)).toEqual(
      expect.arrayContaining(['iPhone', 'AI']),
    )
    const compound = 'The red fox keeps a food cache. A red fox leaves tracks in fresh snow.'
    const result = localTerms(compound)
    expect(result.map((t) => t.title)).toEqual(['Red fox'])
    expect(result[0].body).toContain('tracks')
  })
  it('keeps hints in order and reuses actual appearances instead of partial word matches', () => {
    const fox = makeNote('Animals/Fox.md', 'No outside excerpt')
    const moss = makeNote('Plants/Moss.md', 'Do not include private body')
    const note = makeNote('Ground.md', 'A foxglove is flowering. New moss covers the ground.')
    const list = localTerms(note.text, 'soil, roots', [fox, moss, note], note)
    expect(list.slice(0, 3).map((t) => t.title)).toEqual(['soil', 'roots', 'Moss'])
    expect(list.some((t) => t.title === 'Fox')).toBe(false)
    expect(JSON.stringify(list)).not.toContain('private')
    expect(list.find((t) => t.title === 'Moss')?.body).toBe('> New moss covers the ground.')
  })
  it('quotes short passages and ignores front matter, tables, comments, code and URLs', () => {
    const doc =
      '---\nalias: HiddenAlias\n---\n\n<!-- PrivateTerm -->\n## First\n~~~\nPrivateCode\n~~~\n| Alpha | OtherColumn |\n\nA visit to **Palazzo Ducale**. ' +
      'hello '.repeat(350) +
      '\nhttps://private.example/path\n%% HiddenEnd'
    const result = localTerms(doc, 'hello')
    expect(JSON.stringify(result)).not.toMatch(/hidden|private|column|alpha/i)
    expect(result.map((t) => t.title)).toContain('Palazzo Ducale')
    expect(result.every((t) => t.body.length < 900)).toBe(true)
  })
})

describe('connection review', () => {
  const note = makeNote('Page.md', 'Two samples from the **lagoon**.\r\n')
  const a = makeNote('North/Lagoon.md', 'My first note')
  const b = makeNote('South/Lagoon.md', 'My second note')
  const term = { title: 'Lagoon', body: 'Proposed draft' }
  it('requires an explicit choice when two notes share a name and never recreates a missing target', () => {
    const notes = [note, a, b]
    expect(connectionIndex(note, notes).lookup(term).ambiguous).toBe(true)
    const none = linkPlan(note, notes, [term])
    expect(none).toMatchObject({ updated: note.text, added: [], links: [] })
    const picked = { ...term, targetId: b.id }
    const result = linkPlan(note, notes, [picked])
    expect(result.links).toEqual([b])
    expect(result.updated).toContain('**[[South/Lagoon|lagoon]]**')
    expect(b.text).toBe('My second note')
    expect(linkPlan(note, [note, a], [picked])).toMatchObject({
      updated: note.text,
      added: [],
      links: [],
    })
    expect(linkPlan(note, [note], [picked])).toMatchObject({
      updated: note.text,
      added: [],
      links: [],
    })
  })
  it('renames the target while keeping the words, Markdown and newlines at the source', () => {
    const result = linkPlan(note, [note], [{ ...term, title: 'Low tide', anchor: 'Lagoon' }])
    expect(result.updated).toBe('Two samples from the **[[Connections/Low tide|lagoon]]**.\r\n')
    const ref = references(result.updated)[0]
    expect(linkIndex([note, ...result.added])(ref.value, note.path)?.id).toBe(result.added[0].id)
  })
  it('does not accept an AI supplied file binding or anchor', () => {
    const result = parseOutput(
      'scan',
      JSON.stringify({ terms: [{ ...term, targetId: b.id, anchor: 'wrong' }] }),
    )
    expect(result).toEqual({ kind: 'scan', terms: [term] })
  })
})
