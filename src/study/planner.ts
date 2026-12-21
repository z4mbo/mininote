import type { Note } from '../core/model'
import { linkIndex, references } from '../core/links'
import { isTex, title } from '../core/paths'
import { cardId, parseDeck, type Card, type Question, type Deck } from './decks'

export type Entry = { note: Note; deck: Deck; sources: Note[] }
export type Prompt = { noteId: string; card: Card | Question; key: string }
export type Session = { items: Prompt[]; daily?: boolean }
export type Plan = Entry & {
  items: Prompt[]
  due: Prompt[]
  missed: Prompt[]
  correct: number
  next?: number
}

export function library(notes: Note[], vault: Note[] = notes): Entry[] {
  const resolve = linkIndex(vault)
  return notes
    .flatMap<Entry>((note) => {
      const deck =
        !note.trashed &&
        !/^Templates\//i.test(note.path) &&
        !isTex(note.path) &&
        parseDeck(note.text)
      if (!deck) return []
      const header = note.text.split(/^## /m, 1)[0]
      const sources = [
        ...new Set(
          references(header).flatMap((ref) => {
            const match = resolve(ref.value, note.path, ref.kind)
            return match && match.id !== note.id ? [match] : []
          }),
        ),
      ]
      return [{ note, deck, sources }]
    })
    .sort((a, b) => title(a.note.path).localeCompare(title(b.note.path)))
}

// Buckets use local midnights so cards stay on their civil day when the
// clock changes. The first bucket includes overdue and unseen cards.
export function plan(entries: Entry[], now: number) {
  const week = Array.from({ length: 7 }, (_, i) => {
    const date = new Date(now)
    date.setHours(0, 0, 0, 0)
    date.setDate(date.getDate() + i)
    return { start: date.getTime(), count: 0 }
  })
  const end = new Date(week[6].start)
  end.setDate(end.getDate() + 1)
  let next: number | undefined
  let total = 0
  let missed = 0
  const sets = entries.map<Plan>((entry) => {
    const { note, deck } = entry
    const set: Plan = { ...entry, items: [], due: [], missed: [], correct: 0 }
    for (const card of deck.cards) {
      const key = cardId(card)
      const prompt = { noteId: note.id, card, key }
      const score = note.reviews?.[key]
      set.items.push(prompt)
      if (deck.kind === 'quiz') {
        if (!score) continue
        if (score.interval === 0) {
          set.missed.push(prompt)
          missed++
        } else set.correct++
        continue
      }
      const due = score?.due ?? 0
      if (due <= now) {
        set.due.push(prompt)
        total++
      } else {
        set.next = Math.min(set.next ?? Infinity, due)
        next = Math.min(next ?? Infinity, due)
      }
      if (due < end.getTime()) {
        const day = week.findLast((d) => d.start <= due) ?? week[0]
        day.count++
      }
    }
    return set
  })
  return { sets, total, week, next, missed }
}

// Rotate between sets instead of letting one large set dominate a short session.
// Retire exhausted sets in each round so the work is linear in cards and sets.
export function dailySession(sets: Plan[], kind: 'due' | 'missed' = 'due'): Session {
  const items: Prompt[] = []
  let round = sets.map((s) => s[kind]).filter((cards) => cards.length)
  for (let i = 0; round.length; i++) {
    const more: Prompt[][] = []
    for (const cards of round) {
      items.push(cards[i])
      if (cards.length > i + 1) more.push(cards)
    }
    round = more
  }
  return { items, daily: true }
}

export function mistakeCards(prompts: Prompt[]): Deck {
  const cards: Card[] = []
  const seen = new Set<string>()
  for (const { card, key } of prompts) {
    if (!('choices' in card) || seen.has(key)) continue
    seen.add(key)
    const answer = card.choices[card.correct]
    cards.push({
      question: card.question,
      answer:
        card.explanation && card.explanation !== answer
          ? answer + ' — ' + card.explanation
          : answer,
    })
  }
  return { kind: 'flashcards', cards }
}

export function quantity(n: number, name: string) {
  return n + ' ' + name + (n === 1 ? '' : 's')
}

export function dueDate(ms: number, now: number) {
  if (ms - now < 60000) return 'in a minute'
  const today = new Date(now)
  today.setHours(24, 0, 0, 0)
  if (ms < today.getTime())
    return 'at ' + new Date(ms).toLocaleTimeString('en', { hour: 'numeric', minute: '2-digit' })
  today.setDate(today.getDate() + 1)
  if (ms < today.getTime()) return 'tomorrow'
  return 'on ' + new Date(ms).toLocaleDateString('en', { month: 'short', day: 'numeric' })
}
