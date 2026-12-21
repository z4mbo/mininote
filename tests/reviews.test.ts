import { describe, it, expect } from 'vitest'
import { makeNote } from '../src/core/model'
import { storage } from '../src/core/db'
import { Notebook } from '../src/core/store'
import { cardId, deckText, progressId, schedule } from '../src/study/decks'
import { exportReviews, importReviews, mergeReviews } from '../src/study/reviews'
import { merge, validate, type Manifest } from '../src/sync/merge'

const q1 = { question: 'One?', answer: 'Uno' }
const q2 = { question: 'Two?', answer: 'Due' }
const deck = (cards = [q1, q2]) => deckText({ kind: 'flashcards', cards })
const first = schedule(undefined, 'good', 100)
const second = schedule(undefined, 'easy', 110)
const scores = { [cardId(q1)]: first, [cardId(q2)]: second }
const one = { [cardId(q1)]: first }
const two = { [cardId(q2)]: second }
const note = (reviews = one) => makeNote('Study/Counting.md', deck(), { reviews })
const manifest = async (reviews = {}): Promise<Manifest> => ({
  schema: 1,
  files: [
    {
      path: 'Study/Counting.md',
      hash: 'a'.repeat(64),
      size: 11,
      modified: 144,
      reviews: await exportReviews(note(reviews)),
    },
  ],
})
describe('cross-device flashcards', () => {
  it('changes card identities only when their text changes', async () => {
    const wire = await exportReviews(note(scores))
    expect(JSON.stringify(wire)).not.toMatch(/One|Uno|Two|Due/)
    expect(await importReviews(deck([q2, q1]), wire)).toEqual(scores)
    expect(await importReviews(deck([q2, { ...q1, answer: 'Una' }]), wire)).toEqual(two)
    expect(await importReviews('Plain note', wire)).toBeUndefined()
  })
  it('merges concurrent review schedules in either order without copying the note', async () => {
    const [base, a, b] = await Promise.all([manifest(), manifest(one), manifest(two)])
    a.defaultFolder = 'Study'
    a.folders = ['Ideas']
    b.folders = ['Research']
    const left = merge(base, a, b)
    const right = merge(base, b, a)
    expect(left.data).toEqual(right.data)
    expect(left.data.files).toHaveLength(1)
    expect(left.data.defaultFolder).toBe('Study')
    expect(left.data.folders).toEqual(['Ideas', 'Research'])
    expect(left.conflicts.size).toBe(0)
    expect(await importReviews(deck(), left.data.files[0].reviews)).toEqual(scores)
    expect(mergeReviews(one, { [cardId(q1)]: second })).toEqual({ [cardId(q1)]: second })
    expect(mergeReviews({ [cardId(q1)]: second }, one)).toEqual({ [cardId(q1)]: second })
  })
  it('validates incoming folder paths and review fields', async () => {
    const data = await manifest(one)
    for (const defaultFolder of [
      '..',
      'Other/../Docs',
      'node_modules/Test',
      'Study/Counting.md/Secrets',
    ])
      expect(() => validate({ ...data, defaultFolder })).toThrow()
    data.files[0].reviews = { bad: first }
    expect(() => validate(data)).toThrow()
    data.files[0].reviews = { ['a'.repeat(64)]: { ...first, due: -1 } }
    expect(() => validate(data)).toThrow()
  })
  it('migrates existing schedules and keeps simultaneous local grades', async () => {
    const a = await Notebook.open()
    await a.createVault('Practice')
    const id = a.create('Study', 'Counting', deck())
    await a.flush()
    const key = 'study:' + a.state().vault.id
    await storage.set(key, { [progressId(id, q1)]: first })
    const [b, c] = await Promise.all([Notebook.open(), Notebook.open()])
    expect(b.state().notes[0].reviews).toEqual(one)
    expect(await storage.get(key)).toBeUndefined()
    b.review(id, cardId(q1), 'good')
    c.review(id, cardId(q2), 'hard')
    await Promise.all([b.flush(), c.flush()])
    const reloaded = (await Notebook.open()).state().notes[0]
    expect(reloaded.reviews?.[cardId(q1)].reps).toBe(2)
    expect(reloaded.reviews?.[cardId(q2)].reps).toBe(1)
    expect(reloaded.text).toBe(deck())
  })
})
