import { useState } from 'react'
import { Check, ChevronRight, Pencil, Trash2 } from 'lucide-react'
import type { Card, Deck, Question } from './decks'
import { line } from './decks'

export function ReviewCards({
  deck,
  change,
  editing,
}: {
  deck: Deck
  change: (deck: Deck) => void
  editing: (value: boolean) => void
}) {
  const [edit, setIndex] = useState<number>()
  function setEdit(i?: number) {
    editing(i !== undefined)
    setIndex(i)
  }
  const [draft, setDraft] = useState<Card | Question>()
  function remove(i: number) {
    if (deck.cards.length === 1) return
    if (deck.kind === 'quiz') change({ ...deck, cards: deck.cards.filter((_, k) => k !== i) })
    else change({ ...deck, cards: deck.cards.filter((_, k) => k !== i) })
    setEdit(undefined)
  }
  function save(i: number) {
    if (!draft || !valid) return
    if (deck.kind === 'quiz' && 'choices' in draft) {
      const updated = {
        question: line(draft.question),
        choices: draft.choices.map(line),
        correct: draft.correct,
        explanation: line(draft.explanation),
      }
      change({ ...deck, cards: deck.cards.map((c, k) => (k === i ? updated : c)) })
    } else if (deck.kind === 'flashcards' && 'answer' in draft) {
      const updated = { question: line(draft.question), answer: line(draft.answer) }
      change({ ...deck, cards: deck.cards.map((c, k) => (k === i ? updated : c)) })
    }
    setEdit(undefined)
  }
  const valid =
    draft &&
    draft.question.trim() &&
    ('answer' in draft
      ? draft.answer.trim()
      : draft.explanation.trim() &&
        draft.choices.every((c) => c.trim()) &&
        new Set(draft.choices.map((c) => line(c).toLocaleLowerCase())).size ===
          draft.choices.length)
  return (
    <div className="ai-deck">
      {deck.cards.map((card, i) => (
        <details key={i} open={edit === i || (edit === undefined && i === 0)}>
          <summary>
            <b>{String(i + 1).padStart(2, '0')}</b>
            {card.question}
            <ChevronRight size={14} />
          </summary>
          {edit === i && draft ? (
            <form
              className="form card-edit"
              onSubmit={(e) => {
                e.preventDefault()
                save(i)
              }}
            >
              <label>
                Question
                <textarea
                  className="field"
                  rows={2}
                  maxLength={280}
                  value={draft.question}
                  onChange={(e) => setDraft({ ...draft, question: e.target.value })}
                />
              </label>
              {'answer' in draft ? (
                <label>
                  Answer
                  <textarea
                    rows={3}
                    className="field"
                    value={draft.answer}
                    maxLength={1500}
                    onChange={(e) => setDraft({ ...draft, answer: e.target.value })}
                  />
                </label>
              ) : (
                <>
                  <span>Choose the correct answer</span>
                  {draft.choices.map((choice, j) => (
                    <div className="option-edit" key={j}>
                      <input
                        type="radio"
                        name="correct"
                        checked={j === draft.correct}
                        aria-label={'Correct answer ' + (j + 1)}
                        onChange={() => setDraft({ ...draft, correct: j })}
                      />
                      <input
                        aria-label={'Choice ' + (j + 1)}
                        value={choice}
                        maxLength={400}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            choices: draft.choices.map((c, k) => (k === j ? e.target.value : c)),
                          })
                        }
                      />
                    </div>
                  ))}
                  <label>
                    Explanation
                    <textarea
                      className="field"
                      rows={3}
                      value={draft.explanation}
                      maxLength={1300}
                      onChange={(e) => setDraft({ ...draft, explanation: e.target.value })}
                    />
                  </label>
                </>
              )}
              <div className="form-end">
                <button type="button" className="button quiet" onClick={() => setEdit(undefined)}>
                  Cancel
                </button>
                <button className="button" disabled={!valid}>
                  Save changes
                </button>
              </div>
            </form>
          ) : (
            <>
              {'answer' in card ? (
                <p>{card.answer}</p>
              ) : (
                <>
                  {card.choices.map((choice, j) => (
                    <p key={j} className={j === card.correct ? 'correct' : ''}>
                      {String.fromCharCode(65 + j)}. {choice}
                      {card.correct === j && <Check size={14} />}
                    </p>
                  ))}
                  <p>{card.explanation}</p>
                </>
              )}
              <div className="ai-tools">
                <button
                  onClick={() => {
                    setDraft(card)
                    setEdit(i)
                  }}
                >
                  <Pencil size={13} />
                  Edit
                </button>
                <button disabled={deck.cards.length === 1} onClick={() => remove(i)}>
                  <Trash2 size={13} />
                  Remove
                </button>
              </div>
            </>
          )}
        </details>
      ))}
    </div>
  )
}
