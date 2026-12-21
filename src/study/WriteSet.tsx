import { useState } from 'react'
import { ArrowRight, Plus, Sparkles, X } from 'lucide-react'
import { Dialog, IconButton } from '../ui'
import { message } from '../core/store'
import type { Card, Deck } from './decks'
import type { Task } from '../ai/tasks'

export function WriteSet({
  save,
  close,
  hasSource,
  ask,
}: {
  save: (title: string, deck: Deck) => void
  close: () => void
  hasSource: boolean
  ask: (task: Task) => void
}) {
  const [name, title] = useState('')
  const [questions, change] = useState<Card[]>([{ question: '', answer: '' }])
  const [error, warn] = useState('')
  const complete = questions.filter((q) => q.question.trim() && q.answer.trim())
  function update(i: number, patch: Partial<Card>) {
    change(questions.map((q, j) => (i === j ? { ...q, ...patch } : q)))
  }
  return (
    <Dialog title="New study set" close={close} className="write-set">
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault()
          if (!complete.length || complete.length !== questions.length) {
            warn('Fill in both sides of each card.')
            return
          }
          try {
            save(name, { kind: 'flashcards', cards: complete })
          } catch (e) {
            warn(message(e))
          }
        }}
      >
        {hasSource && (
          <>
            <p>Generate from the current note</p>
            <div className="study-generate">
              <button type="button" className="button" onClick={() => ask('flashcards')}>
                <Sparkles />
                Flashcards
              </button>
              <button type="button" className="button" onClick={() => ask('quiz')}>
                <Sparkles />
                Quiz
              </button>
            </div>
            <hr />
          </>
        )}
        <label>
          Create cards by hand
          <input
            value={name}
            data-focus
            required
            maxLength={124}
            onChange={(e) => title(e.target.value)}
            placeholder="Set name"
          />
        </label>
        {questions.map((card, i) => (
          <div className="manual-pair" key={i}>
            <input
              aria-label={'Question ' + (i + 1)}
              required
              placeholder="Question"
              maxLength={400}
              value={card.question}
              onChange={(e) => update(i, { question: e.target.value })}
            />
            <input
              aria-label={'Answer ' + (i + 1)}
              required
              placeholder="Answer"
              maxLength={1200}
              value={card.answer}
              onChange={(e) => update(i, { answer: e.target.value })}
            />
            {questions.length > 1 && (
              <IconButton
                icon={X}
                label="Remove card"
                onClick={() => change(questions.filter((_, k) => k !== i))}
              />
            )}
          </div>
        ))}
        {error && (
          <p role="alert" className="danger">
            {error}
          </p>
        )}
        <div className="form-end">
          <button
            type="button"
            className="button quiet"
            onClick={() => {
              change([...questions, { question: '', answer: '' }])
              requestAnimationFrame(() =>
                Array.from(
                  document.querySelectorAll<HTMLInputElement>('.manual-pair input:first-child'),
                )
                  .at(-1)
                  ?.focus(),
              )
            }}
          >
            <Plus />
            Add card
          </button>
          <button className="button primary" disabled={!name.trim() || !complete.length}>
            Save set <ArrowRight />
          </button>
        </div>
      </form>
    </Dialog>
  )
}
