import { describe, it, expect } from 'vitest'
import { makeNote } from '../src/core/model'
import { starterNotes } from '../src/core/starter'
import { discover } from '../src/core/discover'
import { relatedLink } from '../src/core/relatedLink'
import { linkIndex, references } from '../src/core/links'

describe('relationships between notes', () => {
  it('finds a detail in two different sentences in the starter vault', () => {
    const notes = starterNotes(),
      source = notes[0]
    const walk = notes.find((n) => n.path.endsWith('Evening walk.md'))!
    const [match] = discover(source, notes)
    expect(match.id).toBe(walk.id)
    expect(match.kind).toBe('related')
    expect(source.text.slice(match.left?.from, match.left?.to)).toBe('pocket notebook')
    expect(walk.text.slice(match.right?.from, match.right?.to)).toBe('pocket notebook')
    expect(relatedLink(source, walk, notes)?.line).toBe('[[Journal/Evening walk]]')
    expect(relatedLink(source, walk, notes, match.left)?.line).toBe(
      '[[Journal/Evening walk|pocket notebook]]',
    )
  })
  it('finds unlinked titles in both directions and keeps original spelling and CRLF bytes', () => {
    const source = makeNote('Trips/Laguna.md', 'Una sera.\r\n\r\nA piedi per San Giorgio.\r\n')
    const church = makeNote('Venezia/San Giorgio.md', 'Vaporetto')
    const moon = makeNote('Luna.md', 'La laguna si riempie di luce.')
    const notes = [source, church, moon]
    const matches = discover(source, notes)
    const forward = matches.find((m) => m.id === church.id)
    const backward = matches.find((m) => m.id === moon.id)
    expect(forward?.kind).toBe('outgoing')
    expect(backward?.kind).toBe('incoming')
    expect(relatedLink(source, church, notes, forward?.left)?.text).toBe(
      'Una sera.\r\n\r\nA piedi per [[Venezia/San Giorgio|San Giorgio]].\r\n',
    )
    expect(relatedLink(moon, source, notes, backward?.right)?.text).toBe(
      'La [[Trips/Laguna|laguna]] si riempie di luce.',
    )
  })
  it('keeps pages with duplicate titles distinct and resolves folder collisions', () => {
    const source = makeNote('Trips/Caves.md', 'Look for the Snow petrel.')
    const a = makeNote('Birds/Snow petrel.md'),
      b = makeNote('Trips/Birds/Snow petrel.md')
    const notes = [source, a, b]
    const found = discover(source, notes)
    expect(found).toHaveLength(2)
    for (const n of [a, b]) {
      const plan = relatedLink(source, n, notes, found.find((r) => r.id === n.id)!.left)!
      expect(linkIndex(notes)(references(plan.text)[0].value, source.path)?.id).toBe(n.id)
    }
    expect(relatedLink(source, a, notes, found[0].left)?.line).toBe(
      '[[/Birds/Snow petrel|Snow petrel]]',
    )
  })
  it('excludes private markup, old links, templates, study decks and common phrases', () => {
    const source = makeNote('Basil.md', 'Introduction and summary.\n\nFresh lemon zest for supper.')
    const hidden = [
      '---  \nspice: Basil\n---\nNo names here.',
      '%%Basil%%',
      '<!-- Basil -->',
      '~~~js\nBasil\n~~~',
      '![Basil](img.png)',
      '\x60Basil\x60',
      '$Basil$',
      '| Basil |',
      '[Basil]: /herbs.md',
      '[Basil](https://example.test)',
      'Fresh lemon zest [[Basil]]',
      'Fresh lemon zest [Basil](Basil.md)',
      'The introduction and summary.',
    ].map((text, i) => makeNote('Recipe ' + i + '.md', text))
    const notes = [
      source,
      ...hidden,
      makeNote('Templates/Herbs.md', 'Basil'),
      makeNote('Article.tex', 'Fresh lemon zest'),
      makeNote('Waste.md', 'Basil', { trashed: 3 }),
      makeNote('Study.md', '---\nmininote: quiz\n---\nBasil'),
    ]
    expect(discover(source, notes)).toEqual([])
    expect(relatedLink(hidden[1], source, notes, { from: 2, to: 7 })).toBeUndefined()
    expect(relatedLink(source, hidden.at(-3)!, notes)).toBeUndefined()
  })
  it('never applies an old span after another device edits or moves either note', () => {
    const a = makeNote('Coral.md', 'A long journey'),
      b = makeNote('Journey.md', 'Two trains')
    const span = discover(a, [a, b])[0].left
    expect(relatedLink(a, b, [{ ...a, text: 'Moved' }, b], span)).toBeUndefined()
    expect(relatedLink(a, b, [a, { ...b, path: 'New.md' }], span)).toBeUndefined()
    expect(relatedLink(a, b, [a], span)).toBeUndefined()
  })
  it('prefers a specific noun phrase over text repeated in every entry', () => {
    const a = makeNote('A.md', 'Daily reflection\n\nBeneath the copper beech.')
    const others = Array.from({ length: 36 }, (_, i) =>
      makeNote('Entry ' + i + '.md', 'Daily reflection\n\nA grey morning.'),
    )
    const b = makeNote('Park.md', 'The copper beech has changed colour.')
    expect(discover(a, [a, ...others, b]).map((r) => r.id)).toEqual([b.id])
  })
})
