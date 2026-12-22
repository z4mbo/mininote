import { describe, expect, it } from 'vitest'
import { backlink, observe, related, standing } from '../src/ai/sparks'
import { discover } from '../src/core/discover'
import { makeNote } from '../src/core/model'
import { starterNotes } from '../src/core/starter'
import { plain, unwrap } from '../src/core/trails'

const page = (text: string, path = 'Page.md') => makeNote(path, text)
const quotes = (text: string) => observe(page(text)).map((s) => s.quote)

describe('remarks in the margin', () => {
  it('quotes the other note word for word, and the shared phrase on this one', () => {
    const notes = starterNotes()
    const match = discover(notes[0], notes)[0]
    const spark = related(notes[0], match, notes)!
    expect(spark).toMatchObject({
      label: 'Also in Evening walk',
      word: 'pocket notebook',
      quote: 'pocket notebook',
      link: true,
    })
    expect(spark.before + spark.word + spark.after).toBe(
      'Bring the pocket notebook from Travel photography.',
    )
  })

  it('says nothing about one everyday word, and keeps two words or a name', () => {
    const notes = starterNotes()
    for (const path of ['Welcome to Mininote.md', 'Journal/Morning pages.md']) {
      const source = notes.find((n) => n.path === path)!
      const matches = discover(source, notes)
      expect(matches.length).toBeGreaterThan(0)
      for (const match of matches) {
        const spark = related(source, match, notes)
        if (spark?.kind === 'related') expect(spark.quote).toMatch(/\s|^\p{Lu}/u)
      }
    }
    const a = page('Rain on the harbour, and Shackleton again.', 'A.md')
    const b = page('Shackleton kept a harbour in mind.', 'B.md')
    const at = (word: string) => ({
      id: b.id,
      kind: 'related' as const,
      left: { from: a.text.indexOf(word), to: a.text.indexOf(word) + word.length },
      right: { from: b.text.indexOf(word), to: b.text.indexOf(word) + word.length },
    })
    expect(related(a, at('harbour'), [a, b])).toBeUndefined()
    expect(related(a, at('Shackleton'), [a, b])).toMatchObject({ label: 'Also in B' })
  })

  it('renames or retires a remark when the vault changes under it', () => {
    const notes = starterNotes()
    const [kyoto] = notes
    const spark = related(kyoto, discover(kyoto, notes)[0], notes)!
    const walk = spark.note!
    const now = (source: Partial<typeof kyoto>, other: Partial<typeof walk>) => {
      const [a, b] = [
        { ...kyoto, ...source },
        { ...walk, ...other },
      ]
      return standing(spark, a, [a, b])
    }
    expect(now({}, {})?.label).toBe('Also in Evening walk')
    expect(now({}, { path: 'Journal/Night walk.md' })).toMatchObject({
      label: 'Also in Night walk',
      note: { path: 'Journal/Night walk.md' },
    })
    expect(now({}, { trashed: 1 })).toBeUndefined()
    expect(now({}, { text: 'Bring nothing.' })).toBeUndefined()
    expect(now({ text: 'Bring nothing.' }, {})).toBeUndefined()
    // Linked from either side, there is nothing left to suggest.
    expect(now({ text: kyoto.text + '\n\n[[Evening walk]]' }, {})).toBeUndefined()
    expect(now({}, { text: walk.text + ' [[Kyoto in spring]]' })).toBeUndefined()

    const link = backlink(kyoto, notes)!
    const other = { ...link.note!, path: 'Travel/Bag.md' }
    expect(standing(link, kyoto, [kyoto, other])?.label).toBe('Bag links here')
    expect(standing(link, kyoto, [kyoto, { ...other, text: 'Empty.' }])).toBeUndefined()
  })

  it('shows the sentence that links here, and ignores notes in the trash', () => {
    const home = page('Home', 'Harbour.md')
    const other = page('One. We met at [[Harbour|the harbour]] in May. Two.', 'Letters.md')
    expect(backlink(home, [home, other])).toMatchObject({
      label: 'Letters links here',
      before: 'We met at ',
      word: 'the harbour',
    })
    expect(backlink(home, [home, { ...other, trashed: 1 }])).toBeUndefined()
    const coded = page('Run **`tide()` from [[Harbour]]** when\nthe moon is up.', 'Code.md')
    expect(backlink(home, [home, coded])).toMatchObject({
      before: 'Run tide() from ',
      word: 'Harbour',
      after: ' when the moon is up.',
    })
  })

  it.each([
    ['', 'To begin, on the page'],
    ['A line about the tide. Where does it go at night?', 'A question left open'],
    [Array(50).fill('word').join(' ') + '.', 'A long breath'],
    [Array(60).fill('Six small words sit here now.').join(' '), 'Finding its shape'],
    ['Some opening prose sits here.\n\n> Leave room for getting lost.', 'A line to follow'],
    ['- [x] Done\n- [ ] Buy *film*\n- [ ] Pack', 'First of 2 open tasks'],
    ['- [x] Done\n- [ ] Pack', 'Still open'],
  ])('finds one thing to say about %j', (text, label) => {
    expect(observe(page(text))[0]?.label).toBe(label)
  })

  it('follows a quotation before the prose that comes after it', () => {
    const text =
      'An opening line of prose here.\n\n> Leave room for getting lost.\n\nPack the small camera last.'
    expect(quotes(text)).toEqual(['Leave room for getting lost.'])
  })

  it('quotes only what was written, and nothing with a gap in it', () => {
    const asked = 'What does `useEffect()` do to my_var_name when $x^2$ is `null`?'
    expect(quotes(asked)).toEqual([])
    expect(quotes('Does my_var_name hold 2 * 3 * 4 or not?')).toEqual([
      'Does my_var_name hold 2 * 3 * 4 or not?',
    ])
    expect(quotes('Is **this one *really* bold** or ~~not~~ at all?')).toEqual([
      'Is this one really bold or not at all?',
    ])
    expect(quotes('Here is a plain sentence. ![A cat asleep on the old chair](cat.png)')).toEqual([
      'Here is a plain sentence.',
    ])
    expect(observe(page('![[harbour.png|A harbour seen from the hill]]'))).toMatchObject([
      { label: 'To begin, on the page' },
    ])
    expect(quotes('- [ ] Run `npm test`')).toEqual(['Run npm test'])
  })

  it('points at the plain words of a task, beside math, pictures and entities', () => {
    for (const [task, name, quote] of [
      ['Solve $x^2 = 4$ before Monday', 'Solve $x^2 = 4$ before Monday', 'before Monday'],
      ['Buy ![A bag](bag.png) for the trip', 'Buy for the trip', 'for the trip'],
      ['Ask Tom &amp; Ana &lt; 9', 'Ask Tom & Ana < 9', 'Ask Tom'],
      ['Pay $5 and then $10 more', 'Pay $5 and then $10 more', 'Pay $5 and then $10 more'],
    ])
      expect(observe(page('- [ ] ' + task))).toMatchObject([
        { before: name, quote, act: 'Show on the page' },
      ])
    // Nor does it point at the same words said somewhere else.
    const [vague] = observe(page('The proof was long.\n\n- [ ] $E = mc^2$ proof'))
    expect(vague).toMatchObject({ before: '$E = mc^2$ proof', quote: '' })
    // With no plain words there is nothing to show.
    const [bare] = observe(page('- [ ] $x^2 = 4$.'))
    expect(bare).toMatchObject({ before: '$x^2 = 4$.', quote: '' })
    expect(bare.act).toBeFalsy()
    expect(observe(page('> The tide &amp; all it brings to us.'))).toMatchObject([
      { before: 'The tide & all it brings to us.', quote: 'all it brings to us.' },
    ])
  })

  it('takes a question mark inside an address for what it is', () => {
    const line = 'Read https://ferry.example/a/path?with=query&and=more and say what you think.'
    expect(observe(page(line))).toMatchObject([{ label: 'A line to follow', quote: line }])
    expect(quotes('We left early. Did it rain? Where did they go after that?')[0]).toBe(
      'Where did they go after that?',
    )
  })

  it('reads a paragraph that opens with a link or holds an alias', () => {
    expect(quotes('[The ferry](https://ferry.example/a_(b)) leaves at dawn every day.')).toEqual([
      'The ferry leaves at dawn every day.',
    ])
    expect(quotes('We met by [[Harbour|the harbour]] early in May.')).toEqual([
      'We met by the harbour early in May.',
    ])
    expect(quotes('[ferry]: https://ferry.example/where/does/it/go')).toEqual([])
  })

  it('joins a sentence wrapped by hand, and leaves jottings and poems alone', () => {
    expect(quotes('Where does the tide go\nwhen nobody is\nlooking at it?')).toEqual([
      'Where does the tide go when nobody is looking at it?',
    ])
    expect(quotes('> A line that someone else wrote\n> and that ends here.')).toEqual([
      'A line that someone else wrote and that ends here.',
    ])
    expect(quotes('Buy milk\nCall mother\nWhere did I leave the keys?')).toEqual([
      'Where did I leave the keys?',
    ])
    expect(unwrap('- [ ] Pack the\n  bags\n- [ ] Go\n\n## Then\nrest')).toEqual([
      '- [ ] Pack the bags',
      '- [ ] Go',
      '',
      '## Then',
      'rest',
    ])
  })

  it('follows the end of the writing, in a long note too', () => {
    const early = 'Why is this the very first question?\n\n'
    const middle = 'A steady line of the log.\n\n'.repeat(3200)
    const code = '```\nis this code or not at all?\n```\n\n'
    const [last, line] = observe(page(early + code + middle + 'Did the boat come back at last?'))
    expect(last.quote).toBe('Did the boat come back at last?')
    expect(line.label).toBe('Finding its shape')
    const wall = 'All on one line and it goes on. '.repeat(3000) + 'Did it ever end for them?'
    expect(quotes(wall)[0]).toBe('Did it ever end for them?')
    expect(quotes(wall + '\n')[0]).toBe('Did it ever end for them?')
  })

  it('takes only marks that Markdown would take', () => {
    for (const [text, bare] of [
      ['*It* is __so__ **_very_ late**', 'It is so very late'],
      ['snake_case_name and 5 * 3', 'snake_case_name and 5 * 3'],
      ['\\*not em\\* and `a*b*c`', '*not em* and a*b*c'],
      ['## See [[Trips/Kyoto|the trip]] ![x](y.png)', 'See the trip '],
    ])
      expect(plain(text)).toBe(bare)
  })

  it('never reads code, properties, tables or a study set as prose', () => {
    expect(
      observe(page('---\ntitle: Is this a question for you?\n---\n```\nis this code or not?\n```')),
    ).toMatchObject([{ label: 'To begin, on the page' }])
    expect(observe(page('| what is it now? | b |\n|---|---|'))).toEqual([])
    expect(observe(page('---\nmininote: quiz\n---\nWhy is it so?'))).toEqual([])
  })
})
