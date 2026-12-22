import { describe, expect, it } from 'vitest'
import { backlink, observe, related } from '../src/ai/sparks'
import { discover } from '../src/core/discover'
import { makeNote } from '../src/core/model'
import { starterNotes } from '../src/core/starter'

const page = (text: string, path = 'Page.md') => makeNote(path, text)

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

  it('shows the sentence that links here, and ignores notes in the trash', () => {
    const home = page('Home', 'Harbour.md')
    const other = page('One. We met at [[Harbour|the harbour]] in May. Two.', 'Letters.md')
    expect(backlink(home, [home, other])).toMatchObject({
      label: 'Letters points here',
      before: 'We met at ',
      word: 'Harbour',
    })
    expect(backlink(home, [home, { ...other, trashed: 1 }])).toBeUndefined()
  })

  it.each([
    ['', 'To begin'],
    ['A line about the tide. Where does it go at night?', 'A question left open'],
    [Array(50).fill('word').join(' ') + '.', 'A long breath'],
    [Array(60).fill('Six small words sit here now.').join(' '), 'Finding its shape'],
    ['Some opening prose sits here.\n\n> Leave room for getting lost.', 'Carry on from here'],
    ['- [x] Done\n- [ ] Buy *film*\n- [ ] Pack', '2 things still open'],
  ])('finds one thing to say about %j', (text, label) => {
    expect(observe(page(text))?.label).toBe(label)
  })

  it('never reads code, properties, tables or a study set as prose', () => {
    expect(
      observe(page('---\ntitle: Is this a question for you?\n---\n```\nis this code or not?\n```')),
    ).toMatchObject({ label: 'To begin' })
    expect(observe(page('| what is it now? | b |\n|---|---|'))).toBeUndefined()
    expect(observe(page('---\nmininote: quiz\n---\nWhy is it so?'))).toBeUndefined()
  })
})
