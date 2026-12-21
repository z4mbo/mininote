import type { Card, Deck, Question } from '../study/decks'
import { proseMask, wordPattern } from '../core/markdown'
import { localTerms } from './tasks'

function shuffled<T>(items: T[]) {
  const result = [...items]
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[result[i], result[j]] = [result[j], result[i]]
  }
  return result
}

// No model or invented answers. Every question can be traced to a sentence.
export function practiceFromText(
  kind: 'quiz' | 'flashcards',
  text: string,
  hint: string,
  amount: number,
): Deck {
  const source = proseMask(text.slice(0, 100000))
    .replace(/\0+/g, ' ')
    .replace(
      /\[\[([^\]\n|]+)(?:\|([^\]\n]+))?\]\]/g,
      (_, name, alias) => alias ?? name.split('/').at(-1),
    )
    .replace(/!\[[^\[\]\n]*\]\([^)\n]+\)/g, '')
    .replace(/\[([^\[\]\n]+)\]\([^)\n]+\)/g, '$1')
    .replace(/[*_~]/g, '')
  const rows = source
    .split(/\n+|(?<=[.!?])\s+/)
    .map((s) => s.trim().replace(/^(?:[-+>]\s+|\d+[.)]\s+)?(?:\[[ xX]\]\s+)?/, ''))
    .filter((s) => !s.startsWith('#') && s.length >= 14 && s.length <= 185)
  const terms = localTerms(source, hint)
  const cards: (Card & { line: string })[] = []
  const seen = new Set<string>()
  const usedRows = new Set<string>()
  const poolSize = Math.max(8, amount * 2)
  function add(question: string, answer: string, line: string) {
    const key = answer.toLowerCase()
    if (
      seen.has(key) ||
      answer.length < 2 ||
      answer.length > 100 ||
      question.length > 205 ||
      question.length < 9
    )
      return
    seen.add(key)
    usedRows.add(line)
    cards.push({ question, answer, line })
  }
  for (const term of hint.split(/[,;\n]/, 16)) {
    const value = term.trim()
    if (value.length < 2 || value.length > 100) continue
    const match = wordPattern(value)
    const row = rows.find((r) => !usedRows.has(r) && match.test(r))
    const hit = row?.match(match)
    if (row && hit && row.length - hit[0].length > 9)
      add(row.replace(wordPattern(value, true), '_____'), hit[0], row)
  }
  for (const row of rows) {
    if (cards.length >= poolSize) break
    if (usedRows.has(row)) continue
    const definition = /^(.{2,48}?)\s*(?:: | — | – | = | is | are )(.{8,})/i.exec(row)
    if (definition && definition[1].split(' ').length <= 6)
      add('_____ ' + row.slice(definition[1].length).trim(), definition[1].trim(), row)
  }
  for (const { title } of terms) {
    if (cards.length >= poolSize) break
    const pattern = wordPattern(title, true)
    const row = rows.find((s) => !usedRows.has(s) && s.match(pattern)?.length)
    const word = row?.match(pattern)?.[0]
    if (row && word && row.length - word.length > 9) add(row.replace(pattern, '_____'), word, row)
  }
  // Prefer one term per sentence, then use long nouns and numbers as omissions.
  for (const row of rows) {
    if (cards.length >= poolSize) break
    if (usedRows.has(row)) continue
    const candidates = [...row.matchAll(/\b\d+(?:[.,]\d+)?\b|[\p{L}][\p{L}\d'-]{4,}/gu)]
      .map((m) => m[0])
      .filter(
        (s) =>
          !/^(these|which|about|their|because|would|there|where|before|while|through|after|other|should)$/i.test(
            s,
          ),
      )
      .sort((a, b) => b.length - a.length)
    const word = candidates.find((s) => !seen.has(s.toLowerCase()))
    if (word) add(row.replace(wordPattern(word, true), '_____'), word, row)
    if (cards.length >= Math.max(4, amount)) break
  }
  const picked = cards.slice(0, amount)
  if (!picked.length)
    throw Error(
      'Use a longer passage with complete sentences, or connect a model to draft questions.',
    )
  if (kind === 'flashcards')
    return { kind, cards: picked.map(({ question, answer }) => ({ question, answer })) }
  const questions: Question[] = picked.flatMap((card) => {
    const others = shuffled(
      cards.filter((c) => c.answer !== card.answer && !wordPattern(c.answer).test(card.question)),
    )
    if (!others.length) return []
    const choices = shuffled([card.answer, ...others.slice(0, 3).map((c) => c.answer)])
    return [
      {
        question: card.question,
        choices,
        correct: choices.indexOf(card.answer),
        explanation: card.line,
      },
    ]
  })
  if (!questions.length)
    throw Error('Include at least two distinct facts or connect a model to draft questions.')
  return { kind, cards: questions }
}
