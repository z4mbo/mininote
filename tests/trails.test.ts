import { describe, it, expect } from 'vitest'
import { makeNote } from '../src/core/model'
import { graphData } from '../src/core/links'
import { linkAppendix, matchGraph, mention, neighborhood, pathsFrom } from '../src/core/trails'
describe('Paths', () => {
  it('finds shortest paths in both directions. A shared tag is not a link', () => {
    const a = makeNote('A.md', '[[B]] #island'),
      b = makeNote('B.md', '[[C]] [[A]]'),
      c = makeNote('C.md', '[[End]] [[A]]'),
      d = makeNote('End.md', '[[End]]')
    const disconnected = makeNote('Spare.md', '#island'),
      deleted = makeNote('Ghost.md', '[[End]]', { trashed: 5 })
    const graph = graphData([a, b, c, d, disconnected, deleted])
    const paths = pathsFrom(graph, a.id)
    expect(paths(a.id)).toEqual([a])
    expect(paths(d.id)).toEqual([a, c, d])
    expect(pathsFrom(graph, d.id)(a.id)).toEqual([d, c, a])
    expect(paths(disconnected.id)).toEqual([])
    expect(paths(deleted.id)).toEqual([])
    expect(pathsFrom(graph, 'missing')(a.id)).toEqual([])
  })
  it('keeps link text, aliases, accents and exact sentence context when traversing backwards', () => {
    const a = makeNote(
      'Cuisine/Bread.md',
      'What do I bake?\r\n\r\nBefore this. Mix in [[Sourdough|the starter]] now! Then rest.\r\nSee [my notebook](../Caf%C3%A9.md) too.',
    )
    const b = makeNote('Cuisine/Sourdough.md'),
      c = makeNote('Café.md')
    const graph = graphData([a, b, c])
    expect(mention(graph, b, a)).toEqual({
      from: a,
      to: b,
      before: 'Mix in ',
      word: 'the starter',
      after: ' now!',
    })
    expect(mention(graph, a, c)).toEqual({
      from: a,
      to: c,
      before: 'See ',
      word: 'my notebook',
      after: ' too.',
    })
    expect(mention(graph, c, b)).toBeUndefined()
    expect(matchGraph(graph, 'CAFE\u0301')).toEqual([c])
    expect(matchGraph(graph, 'cuisine')).toEqual([a, b])
    expect(matchGraph(graph, 'café', b.id)).toEqual([])
  })
  it('uses the entire vault even when only a sample can fit. Isolates never crowd out the selected neighborhood', () => {
    const many = Array.from({ length: 4000 }, (_, i) =>
      makeNote(
        'Log/Page ' + i + '.md',
        i > 2 ? '[[Page ' + (i - 1) + ']]' + (i === 3868 ? ' #Culture/Pages' : '') : '',
      ),
    )
    const graph = graphData(many)
    expect(neighborhood(graph, many, many.at(-1)!.id, 420)).toEqual(many.slice(-420).reverse())
    expect(pathsFrom(graph, many[2].id)(many[3999].id)).toHaveLength(3998)
    expect(matchGraph(graph, '#culture')).toEqual([many[3868]])
    expect(matchGraph(graph, 'Page 25')[0]).toBe(many[25])
    const few = many.slice(0, 29)
    expect(neighborhood(graph, few, many[29].id, 4)).toEqual(few.slice(0, 4))
    expect(many[0].path).toBe('Log/Page 0.md')
  })
  it('verifies a proposed new link before allowing it, preserves original line endings and handles shadowed titles', () => {
    const a = makeNote('Guides/Day.md', 'Fog.\r\n'),
      b = makeNote('Tea #2.md'),
      shadow = makeNote('Guides/Tea #2.md')
    const link = linkAppendix(a, b, [a, b, shadow])
    expect(link?.text).toBe('Fog.\r\n\r\n[[/Tea %232]]\r\n')
    const graph = graphData([{ ...a, text: link!.text }, b, shadow])
    expect(graph.neighbors.get(a.id)).toEqual(new Set([b.id]))
    expect(linkAppendix({ ...a, text: '~~~\nunfinished' }, b, [a, b])).toBeUndefined()
    expect(linkAppendix({ ...a, path: 'day.tex' }, b, [a, b])).toBeUndefined()
    expect(linkAppendix(a, a, [a, b])).toBeUndefined()
  })
})
