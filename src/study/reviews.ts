import type { Note } from '../core/model'
import { checksum } from '../core/bytes'
import { cardId, parseDeck, progressId, type Progress, type RecordBook } from './decks'

export function validReview(score: Progress) {
  const valid = (n: number, max = 8640000000000000) => Number.isSafeInteger(n) && n >= 0 && n <= max
  return (
    !!score &&
    valid(score.due) &&
    valid(score.interval, 365) &&
    valid(score.reps) &&
    valid(score.last)
  )
}

export function sameReviews(a?: RecordBook, b?: RecordBook) {
  if (a === b) return true
  const keys = Object.keys(a ?? {})
  return (
    keys.length === Object.keys(b ?? {}).length &&
    keys.every((key) => {
      const left = a![key],
        right = b?.[key]
      return (
        !!right &&
        left.last === right.last &&
        left.due === right.due &&
        left.interval === right.interval &&
        left.reps === right.reps
      )
    })
  )
}

export function mergeReviews(left?: RecordBook, right?: RecordBook) {
  if (!left || !right) return left ?? right
  const result = { ...left }
  for (const [key, score] of Object.entries(right)) {
    const prior = result[key]
    // A total order makes simultaneous grades converge in every window.
    if (
      !prior ||
      score.last > prior.last ||
      (score.last === prior.last &&
        (score.reps > prior.reps ||
          (score.reps === prior.reps &&
            (score.due > prior.due ||
              (score.due === prior.due && score.interval > prior.interval)))))
    )
      result[key] = score
  }
  return result
}

// The vault manifest only needs a stable identifier and scheduling data.
// Full card text stays in the corresponding Markdown document.
async function keyFor(id: string) {
  return checksum(new TextEncoder().encode(id).buffer)
}
// Bound the number of pending Web Crypto calls even for imported sets
// with thousands of cards. Yield between batches to keep typing responsive.
async function transfer(text: string, scores: RecordBook | undefined, reading: boolean) {
  if (!scores) return
  const total = Object.keys(scores).length
  if (!total) return
  const deck = parseDeck(text)
  if (!deck) return
  const result: RecordBook = {}
  let count = 0
  for (let i = 0; i < deck.cards.length && count < total; i += 32) {
    const cards = deck.cards.slice(i, i + 32)
    await Promise.all(
      cards.map(async (card) => {
        const key = cardId(card)
        if (!reading && !scores[key]) return
        const hash = await keyFor(key)
        const value = scores[reading ? hash : key]
        const target = reading ? key : hash
        if (value && !result[target]) {
          result[target] = value
          count++
        }
      }),
    )
  }
  return count ? result : undefined
}
export function exportReviews(note: Note) {
  return transfer(note.text, note.reviews, false)
}
export function importReviews(text: string, scores?: RecordBook) {
  return transfer(text, scores, true)
}
export function legacyReviews(note: Note, legacy: RecordBook) {
  if (note.reviews) return note
  const deck = parseDeck(note.text)
  if (deck?.kind !== 'flashcards') return note
  const reviews: RecordBook = {}
  for (const card of deck.cards) {
    const score = legacy[progressId(note.id, card)]
    if (validReview(score)) reviews[cardId(card)] = score
  }
  return Object.keys(reviews).length ? { ...note, reviews } : note
}
