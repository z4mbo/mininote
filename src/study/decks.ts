import type { Note } from '../core/model'
import { title } from '../core/paths'
import { wikiPath } from '../core/links'

export interface Card {
  question: string
  answer: string
}
export interface Question {
  question: string
  choices: string[]
  correct: number
  explanation: string
}
export type Deck = { kind: 'flashcards'; cards: Card[] } | { kind: 'quiz'; cards: Question[] }
export type Progress = { due: number; interval: number; reps: number; last: number }
export type RecordBook = Record<string, Progress>
export type Grade = 'again' | 'hard' | 'good' | 'easy'
const day = 86400000

export function schedule(previous: Progress | undefined, grade: Grade, now = Date.now()): Progress {
  const prior = previous?.interval ?? 0
  const days =
    grade === 'again'
      ? 0
      : grade === 'hard'
        ? Math.max(1, Math.round(prior * 1.25))
        : grade === 'good'
          ? Math.max(2, Math.round(prior * 2.35))
          : Math.max(4, Math.round(prior * 3.1))
  const interval = Math.min(days, 365)
  return {
    due: now + (interval ? interval * day : 60000),
    interval,
    reps: (previous?.reps ?? 0) + 1,
    last: now,
  }
}
export function delayLabel(p: Progress) {
  return p.interval ? p.interval + (p.interval === 1 ? ' day' : ' days') : '1 min'
}
export function cardId(card: Card | Question) {
  return JSON.stringify([
    card.question,
    'answer' in card ? card.answer : card.choices[card.correct],
  ])
}
export const progressId = (note: string, card: Card | Question) =>
  JSON.stringify([note, cardId(card)])
export function line(value: string) {
  return value
    .trim()
    .replace(/[\n\r]+/g, ' ')
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '')
    .trim()
}
export function noteRef(note: Note) {
  return '[[' + wikiPath(note.path) + ']]'
}
export function deckText(deck: Deck, source?: Note, sources?: Note[]) {
  const refs = sources?.length
    ? sources.map((n) => '[[/' + wikiPath(n.path) + ']]').join(' · ')
    : source
      ? noteRef(source)
      : ''
  const header = '---\nmininote: ' + deck.kind + '\n---' + (refs ? '\n\nFrom ' + refs : '')
  const sections = deck.cards.map((c) => {
    const question = '## ' + line(c.question)
    if ('answer' in c) return question + '\n\n' + line(c.answer)
    return (
      question +
      '\n\n' +
      c.choices
        .map((choice, i) => '- [' + (i === c.correct ? 'x' : ' ') + '] ' + line(choice))
        .join('\n') +
      '\n\n> ' +
      line(c.explanation)
    )
  })
  return [header, ...sections].join('\n\n') + '\n'
}

export function parseDeck(text: string): Deck | null {
  if (!/^\uFEFF?---\r?\nmininote: /.test(text)) return null
  const normalized = text.replaceAll('\r\n', '\n')
  const kind = normalized.match(/^\uFEFF?---\nmininote: (flashcards|quiz)\n---(?:\n|$)/)?.[1]
  if (!kind) return null
  const blocks = normalized
    .split(/^## /m)
    .slice(1)
    .map((block) => {
      const [question, ...body] = block.trim().split('\n')
      return { question: question.trim(), body: body.join('\n').trim() }
    })
  if (kind === 'flashcards') {
    const cards = blocks
      .filter((b) => b.question && b.body)
      .map((b) => ({ question: b.question, answer: b.body }))
    return cards.length ? { kind, cards } : null
  }
  const cards: Question[] = []
  for (const block of blocks) {
    const choices = [...block.body.matchAll(/^\s*[-+*] \[([ xX])\] (.+)$/gm)]
    const correct = choices.findIndex((m) => m[1] !== ' ')
    if (
      !block.question ||
      choices.length < 2 ||
      correct < 0 ||
      choices.filter((m) => m[1] !== ' ').length !== 1
    )
      continue
    cards.push({
      question: block.question,
      choices: choices.map((m) => m[2].trim()),
      correct,
      explanation: [...block.body.matchAll(/^> ?(.*)$/gm)].map((m) => m[1]).join(' '),
    })
  }
  return cards.length ? { kind: 'quiz', cards } : null
}

export function demoDecks(source: Note) {
  const vocabulary: Card[] = [
    {
      question: 'How do you say “good morning” politely?',
      answer: 'おはようございます · Ohayō gozaimasu',
    },
    {
      question: 'How do you say “thank you very much”?',
      answer: 'ありがとうございます · Arigatō gozaimasu',
    },
    {
      question: 'How can you politely get someone’s attention?',
      answer: 'すみません · Sumimasen (excuse me)',
    },
    { question: 'Which word means “train station”?', answer: '駅 · Eki' },
    { question: 'How do you ask “how much is it?”', answer: 'いくらですか · Ikura desu ka?' },
  ]
  const questions: Question[] = [
    {
      question: 'What is the first stop on our morning itinerary?',
      choices: ['Hōnen-in', 'Fushimi Inari', 'Tokyo Station', 'Arashiyama'],
      correct: 1,
      explanation: 'The checklist begins with a train to Fushimi Inari.',
    },
    {
      question: 'When do we want to start walking?',
      choices: ['At noon', 'After dinner', 'Just before sunrise', 'Late afternoon'],
      correct: 2,
      explanation: 'The canal is quietest just before sunrise.',
    },
    {
      question: 'What film goes in the camera?',
      choices: ['Portra 400', 'Ektar 100', 'Tri-X', 'Gold 200'],
      correct: 0,
      explanation: 'A roll of Portra 400 is on the packing list.',
    },
  ]
  return [
    {
      path: 'Study/Japanese phrases.md',
      text: deckText({ kind: 'flashcards', cards: vocabulary }, source),
    },
    {
      path: 'Study/' + title(source.path) + ' · Quiz.md',
      text: deckText({ kind: 'quiz', cards: questions }, source),
    },
  ]
}
