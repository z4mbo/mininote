import { describe, it, expect } from 'vitest'
import { makeNote } from '../src/core/model'
import { dailySession, library, plan, mistakeCards, dueDate } from '../src/study/planner'
import { cardId, deckText, parseDeck, schedule, type Question } from '../src/study/decks'
import { exportReviews, importReviews } from '../src/study/reviews'

const day = new Date(2026, 9, 24, 16, 0).getTime()
const cards = (name: string, n: number) =>
  Array.from({ length: n }, (_, i) => ({ question: name + ' ' + i, answer: String(i) }))
const set = (name: string, n: number) =>
  makeNote('Study/' + name + '.md', deckText({ kind: 'flashcards', cards: cards(name, n) }))
const questions: Question[] = [
  {
    question: 'Which region?',
    choices: ['Lazio', 'Veneto'],
    correct: 1,
    explanation: 'Venice is in Veneto.',
  },
  { question: 'City?', choices: ['Rome', 'Paris'], correct: 0, explanation: 'An ancient city.' },
]
const quiz = () => makeNote('Study/Travel.md', deckText({ kind: 'quiz', cards: questions }))

describe('Study library', () => {
  it('excludes templates, trashed pages, non-decks and LaTeX files', () => {
    const a = set('Terms', 1)
    const trashed = { ...a, trashed: day }
    const tex = { ...a, path: 'A.tex' }
    const template = { ...a, path: 'Templates/Study.md' }
    expect(
      library([tex, trashed, template, makeNote('About.md', 'hello'), a]).map((e) => e.note.path),
    ).toEqual([a.path])
  })
  it('interleaves due cards without reordering or repeating a small set', () => {
    const a = set('A', 4),
      b = set('B', 1),
      c = set('C', 2)
    a.reviews = { [cardId(cards('A', 3)[1])]: schedule(undefined, 'good', day) }
    const { sets, total } = plan(library([b, c, quiz(), a]), day)
    expect(total).toBe(6)
    const session = dailySession(sets)
    expect(session.items.map((p) => p.card.question)).toEqual([
      'A 0',
      'B 0',
      'C 0',
      'A 2',
      'C 1',
      'A 3',
    ])
    expect(session.items.map((p) => p.noteId)).toEqual([a.id, b.id, c.id, a.id, c.id, a.id])
  })
  it('distinguishes due now, later today, next day and outside the seven local calendar days', () => {
    const a = set('A', 7)
    const tomorrow = new Date(2026, 9, 25).getTime()
    const times = [
      day - 2,
      day,
      day + 60000,
      tomorrow,
      new Date(2026, 9, 30, 23, 59).getTime(),
      new Date(2026, 9, 31).getTime(),
    ]
    a.reviews = Object.fromEntries(
      cards('A', 6).map((card, i) => [
        cardId(card),
        { ...schedule(undefined, 'hard', day), due: times[i] },
      ]),
    )
    const result = plan(library([a]), day)
    expect(result.total).toBe(3)
    expect(result.next).toBe(day + 60000)
    expect(result.week.map((d) => d.count)).toEqual([4, 1, 0, 0, 0, 0, 1])
    expect(result.week.every((d) => new Date(d.start).getHours() === 0)).toBe(true)
    expect(dueDate(tomorrow, day)).toBe('tomorrow')
    expect(plan(library([a]), result.next!).total).toBe(4)
  })
  it('tracks the latest result per question independently of the card queue', async () => {
    const q = quiz()
    q.reviews = {
      [cardId(questions[0])]: schedule(undefined, 'again', day),
      [cardId(questions[1])]: schedule(undefined, 'good', day),
    }
    const wire = await exportReviews(q)
    expect(JSON.stringify(wire)).not.toContain('Veneto')
    expect(await importReviews(q.text, wire)).toEqual(q.reviews)
    const changedText = q.text.replace('Veneto', 'Abruzzo')
    expect(Object.keys((await importReviews(changedText, wire))!)).toHaveLength(1)
    const { sets, missed, total } = plan(library([q]), day + 10 * 86400000)
    expect(missed).toBe(1)
    expect(sets[0].correct).toBe(1)
    expect(total).toBe(0)
    const prompts = dailySession(sets, 'missed').items
    const cards = mistakeCards([...prompts, ...prompts])
    expect(cards.cards).toEqual([
      { question: 'Which region?', answer: 'Veneto — Venice is in Veneto.' },
    ])
    const markdown = deckText(cards, undefined, [q])
    expect(parseDeck(markdown)).toEqual(cards)
    expect(library([makeNote('Study/Review.md', markdown)], [q])[0].sources[0]).toBe(q)
  })
  it('ignores a question that is no longer in the set when syncing a large review history', async () => {
    const a = set('Terms', 111)
    const all = cards('Terms', 112)
    const reviews = Object.fromEntries(
      all.map((card, i) => [cardId(card), schedule(undefined, 'easy', day + i)]),
    )
    const wire = await exportReviews({ ...a, reviews })
    expect(Object.keys(wire!)).toHaveLength(111)
    delete reviews[cardId(all.at(-1)!)]
    expect(await importReviews(a.text, wire)).toEqual(reviews)
  })
})
