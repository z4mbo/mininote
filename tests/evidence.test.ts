import { describe, it, expect } from 'vitest'
import { makeNote } from '../src/core/model'
import { references, linkIndex } from '../src/core/links'
import {
  findEvidence,
  questionPrompt,
  visibleText,
  evidenceText,
  citedMarkdown,
  readingWindow,
} from '../src/ai/evidence'
import { saveDeckPlan } from '../src/ai/tasks'
import { parseDeck, type Deck } from '../src/study/decks'

describe('Asking a vault', () => {
  it('only includes excerpts the reader explicitly picked', async () => {
    const chapter = makeNote(
      'Personal/Roadmap.md',
      '\uFEFF---\r\nsecret: cameraPIN\r\n---\r\nPrivate address.\r\n\r\nBring the [[Private/Camera|camera]] to Kyoto! <!-- testhidden --> %% foo %%\r\n\r\nReservation number.',
    )
    const spare = makeNote('Other.md', 'Two cameras for the second trip.')
    const result = await findEvidence([chapter, spare], 'What did I plan for Kyoto and my camera?')
    expect(result).toHaveLength(2)
    expect(result[0].note.id).toBe(chapter.id)
    expect(result[0].excerpt).toBe('Bring the camera to Kyoto!')
    expect(evidenceText(result.slice(0, 1))).toBe('[1] Roadmap\nBring the camera to Kyoto!')
    const sent = questionPrompt('My camera?', result.slice(0, 1))
    expect(sent).toContain('Bring the camera to Kyoto!')
    expect(sent).not.toMatch(
      /cameraPIN|Private|Other|Personal|Reservation|address|testhidden|second trip/,
    )
    const view = readingWindow(result[0])
    expect(view.fragment).toBe('Bring the camera to Kyoto!')
    expect(view.before).toContain('address')
    expect(view.after).toContain('Reservation')
  })
  it('skips trash, deck answers, templates, comments, link targets, image names and remote URLs', async () => {
    const hidden = makeNote(
      'Notes.md',
      '<!-- privateroute -->\n%% privateroute %%\n[My site](https://privateroute.example/a(1))\n[[privateroute/Book|Book]] ![[privateroute.png]] ![privateroute](secret.svg)\n[myref]: secret/privateroute.md\n<img alt="privateroute" />\nhttps://privateroute.example\n%% privateroute',
    )
    expect(visibleText(hidden)).not.toContain('privateroute')
    const notes = [
      makeNote('Removed.md', 'privateroute', { trashed: 1 }),
      makeNote('Templates/Test.md', 'privateroute'),
      makeNote('Study.md', '\uFEFF---\r\nmininote: quiz\r\n---\r\n## privateroute'),
      makeNote('Paper.tex', 'An equation. % privateroute'),
      hidden,
    ]
    expect(await findEvidence(notes, 'privateroute')).toEqual([])
  })
  it('finds words with accents and punctuation, case, plurals and bullets', async () => {
    const item = makeNote(
      'Projects.md',
      '- [x] C++ course\n- [ ] Buy cameras at Café Milano\n- Write stories',
    )
    const [result] = await findEvidence([item], 'C++ camera café story')
    expect(result.hits).toEqual(['C++', 'cameras', 'Café', 'stories'])
    expect(result.excerpt).toContain('course • Buy cameras')
    expect(readingWindow(result).fragment).toContain('Buy cameras')
    expect(await findEvidence([item], 'Cameraman')).toHaveLength(0)
    await expect(findEvidence([item], 'What do I do?')).rejects.toThrow('topic')
  })
  it('chooses a coherent paragraph near a hit in long text', async () => {
    const item = makeNote(
      'Water.md',
      'River.\n\n' +
        'before '.repeat(450) +
        'Hokusai made a woodblock print. ' +
        'after '.repeat(250) +
        '\n\nOther topic',
    )
    const [result] = await findEvidence([item], 'Hokusai woodblock')
    expect(result.excerpt).toContain('Hokusai made a woodblock print.')
    expect(result.excerpt).not.toContain('Other')
    expect(result.excerpt.length).toBeLessThanOrEqual(352)
    expect(readingWindow(result).before).toContain('before')
    expect(readingWindow(result).after).toContain('after')
  })
  it('resolves cited and uncited sources locally even when names collide', async () => {
    const a = makeNote('Reading #1/Notebook.md', 'Sourdough recipe'),
      b = makeNote('Reading/Notebook.md', 'Sourdough cooking')
    const result = await findEvidence([a, b], 'Sourdough')
    const body = citedMarkdown('Notes [1]. Another [9]. [[1]] [2](other.md)', result)
    expect(body).toContain('Another [9]. [[1]] [2](other.md)')
    expect(body).toContain('## Sources')
    expect(body).toContain('/Reading %231/')
    const clicked = references(body)
      .map((r) => linkIndex([a, b])(r.value, 'Reading/Draft.md', r.kind)?.id)
      .filter(Boolean)
    expect(clicked).toEqual(result.map((r) => r.note.id))
    expect(citedMarkdown('Text [2]\nMore [1]', result)).not.toContain('## Sources')
  })
  it('writes study material that keeps links to each selected page and still parses', () => {
    const notes = [makeNote('Italy/Book.md'), makeNote('France/Book.md')]
    const deck: Deck = { kind: 'flashcards', cards: [{ question: 'Author?', answer: 'Elena' }] }
    const note = saveDeckPlan(notes[0], notes, deck, 'Study', notes)
    expect(parseDeck(note.text)).toEqual(deck)
    expect(references(note.text).map((r) => r.value)).toEqual(['/Italy/Book', '/France/Book'])
  })
  it('ranks rare co-occurrences first across a full vault, bounds output and supports cancellation', async () => {
    const notes = Array.from({ length: 4000 }, (_, i) =>
      makeNote(i + '.md', 'light and water. '.repeat(45)),
    )
    notes[3293] = makeNote('Starfall.md', 'Water in the moonlight. 🌒')
    const work = findEvidence(notes, 'moonlight water')
    const result = await work
    expect(result).toHaveLength(6)
    expect(result[0].note.path).toBe('Starfall.md')
    const abort = new AbortController()
    const pending = findEvidence(notes, 'water', abort.signal)
    abort.abort()
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
  })
})
