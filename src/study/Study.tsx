import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  FileText,
  GraduationCap,
  Layers3,
  ListChecks,
  Plus,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react'
import { Dialog, IconButton } from '../ui'
import { storage } from '../core/db'
import type { Note } from '../core/model'
import { title } from '../core/paths'
import { message } from '../core/store'
import {
  cardId,
  deckText,
  delayLabel,
  parseDeck,
  schedule,
  type Card,
  type Deck,
  type Grade,
  type Question,
  type RecordBook,
} from './decks'
import type { Task } from '../ai/tasks'
import type { WorkspaceActions } from '../workspace/types'
import './study.css'

type Entry = { note: Note; deck: Deck }
type Props = WorkspaceActions & {
  initial: string
  close: () => void
  ask: (task: Task) => void
  source?: Note
}
const grades: Grade[] = ['again', 'hard', 'good', 'easy']
const idFor = (id: string, card: Card | Question) => JSON.stringify([id, cardId(card)])
function dueList({ deck, note }: Entry, progress: RecordBook) {
  const now = Date.now()
  return deck.cards
    .map((_, i) => i)
    .filter(
      (i) => deck.kind === 'quiz' || (progress[idFor(note.id, deck.cards[i])]?.due ?? 0) <= now,
    )
}

function WriteSet({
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
                document
                  .querySelector<HTMLInputElement>('.manual-pair:last-of-type input')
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

function Practice({
  entry,
  ids,
  grade,
  progress,
  exit,
}: {
  entry: Entry
  ids: number[]
  progress: RecordBook
  grade: (key: string, g: Grade) => void
  exit: () => void
}) {
  const [step, advance] = useState(0)
  const [reveal, show] = useState(false)
  const [choice, choose] = useState<number>()
  const [score, addScore] = useState(0)
  const [order, reorder] = useState(ids)
  const [missed, miss] = useState<number[]>([])
  const { deck, note } = entry
  const i = order[step]
  const card = deck.cards[i]
  const quiz = deck.kind === 'quiz'
  const id = card && idFor(note.id, card)
  const cont = useRef<HTMLButtonElement>(null)
  function next(g?: Grade) {
    if (!card) return
    if ('choices' in card && choice !== undefined) {
      if (card.correct === choice) addScore((v) => v + 1)
      else miss((a) => [...a, i])
    } else if (g) {
      grade(id, g)
      if (g === 'again') miss((a) => [...a, i])
    } else return
    advance((v) => v + 1)
    choose(undefined)
    show(false)
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        !card ||
        e.defaultPrevented ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        e.repeat ||
        document.querySelector('dialog[open]')
      )
        return
      if (e.key === ' ' || e.key === 'Enter') {
        if ((e.target as HTMLElement)?.closest('button') && e.key === 'Enter') return
        if (quiz && choice !== undefined) next()
        else if (!quiz) show(true)
        else return
      } else if (/^[1-6]$/.test(e.key)) {
        const index = Number(e.key) - 1
        if ('choices' in card && index < card.choices.length && choice === undefined) choose(index)
        else if (!quiz && reveal && grades[index]) next(grades[index])
        else return
      } else return
      e.preventDefault()
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  })
  useEffect(() => {
    if (choice !== undefined) cont.current?.focus({ preventScroll: true })
  }, [choice])
  if (!card)
    return (
      <div className="study-finish">
        <CircleCheck size={36} />
        <h1>{quiz ? score + ' of ' + order.length + ' correct' : 'Session complete'}</h1>
        <p>
          {quiz
            ? missed.length
              ? 'Give the tricky ones another try.'
              : 'You answered every question correctly.'
            : order.length + ' reviewed. Your next reviews are scheduled on this device.'}
        </p>
        <div>
          <button
            className="button"
            onClick={() => {
              reorder(missed.length ? missed : ids)
              miss([])
              addScore(0)
              advance(0)
            }}
          >
            <RotateCcw />
            {missed.length ? 'Retry missed' : 'Practice again'}
          </button>
          <button className="button primary" onClick={exit}>
            Done <Check />
          </button>
        </div>
      </div>
    )
  return (
    <div className="practice">
      <div className="practice-label">
        <span>{quiz ? 'Quiz' : 'Flashcards'}</span>
        <span>
          {step + 1} / {order.length}
        </span>
      </div>
      <div className="progress-track">
        <div style={{ width: (100 * (step + 1)) / order.length + '%' }} />
      </div>
      <div className="practice-step" key={step}>
        {'answer' in card ? (
          <>
            <button
              className={'study-card ' + (reveal ? 'flipped' : '')}
              aria-label={reveal ? 'Hide answer' : 'Show answer'}
              onClick={() => show(!reveal)}
            >
              <span className="card-face" aria-hidden={reveal}>
                <small>Question</small>
                <span>{card.question}</span>
              </span>
              <span className="card-face card-back" aria-hidden={!reveal}>
                <small>Answer</small>
                <span>{card.answer}</span>
              </span>
            </button>
            {reveal ? (
              <div className="score-row">
                {grades.map((g, index) => (
                  <button onClick={() => next(g)} key={g} title={String(index + 1)}>
                    <span>{g[0].toUpperCase() + g.slice(1)}</span>
                    <small>{delayLabel(schedule(progress[id], g))}</small>
                  </button>
                ))}
              </div>
            ) : (
              <button className="reveal-card button primary" onClick={() => show(true)}>
                Reveal answer <kbd>Space</kbd>
              </button>
            )}
          </>
        ) : (
          <div className="quiz-step">
            <h2>{card.question}</h2>
            {card.choices.map((item, k) => (
              <button
                key={k}
                className={
                  'choice ' +
                  (choice === undefined
                    ? ''
                    : k === card.correct
                      ? 'right'
                      : k === choice
                        ? 'wrong'
                        : 'dim')
                }
                disabled={choice !== undefined}
                onClick={() => choose(k)}
              >
                <span>{String.fromCharCode(65 + k)}</span>
                {item}
                {choice !== undefined && k === card.correct && <Check size={16} />}
                {choice === k && k !== card.correct && <X size={16} />}
              </button>
            ))}
            {choice !== undefined && (
              <div className="explanation" role="status">
                <p>
                  <strong>{choice === card.correct ? 'Correct.' : 'Not quite.'}</strong>{' '}
                  {card.explanation}
                </p>
                <button className="button primary" ref={cont} onClick={() => next()}>
                  {step + 1 === order.length ? 'See result' : 'Next'}
                  <ArrowRight />
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

export function Study({ book, source, close, open, ask, initial, notify }: Props) {
  const { vault, notes } = book.state()
  const entries = useMemo(
    () =>
      notes
        .flatMap<Entry>((note) => {
          const deck = !note.trashed && parseDeck(note.text)
          return deck ? [{ note, deck }] : []
        })
        .sort((a, b) => a.note.path.localeCompare(b.note.path)),
    [notes],
  )
  const [selected, select] = useState(initial)
  const [add, showAdd] = useState(false)
  const [progress, update] = useState<RecordBook>({})
  const [ready, setReady] = useState(book.demo)
  const [ids, setIds] = useState<number[]>()
  const [filter, pick] = useState<'all' | 'flashcards' | 'quiz'>('all')
  const key = 'study:' + vault.id
  useEffect(() => {
    if (book.demo) return
    let mounted = true
    void storage
      .get<RecordBook>(key)
      .then((p) => {
        if (mounted) update(p ?? {})
      })
      .catch(() => notify('Unable to load previous reviews.'))
      .finally(() => {
        if (mounted) setReady(true)
      })
    return () => {
      mounted = false
    }
  }, [key, book])
  const entry = entries.find((e) => e.note.id === selected)
  const due = entries
    .filter((e) => e.deck.kind === 'flashcards')
    .reduce((n, e) => n + dueList(e, progress).length, 0)
  function start(e: Entry) {
    const cards = dueList(e, progress)
    setIds(cards.length ? cards : e.deck.cards.map((_, i) => i))
    select(e.note.id)
  }
  function exit() {
    select('')
    setIds(undefined)
  }
  function grade(k: string, g: Grade) {
    const latest = { ...progress, [k]: schedule(progress[k], g) }
    update(latest)
    if (!book.demo)
      void storage.set(key, latest).catch(() => notify('Could not save your review history.'))
  }
  return (
    <main className="study-view" aria-label="Study">
      <header>
        <button onClick={entry ? exit : close}>
          <ChevronLeft size={17} />
          {entry ? 'Study' : 'Notes'}
        </button>
        {entry && <strong>{title(entry.note.path)}</strong>}
        {entry ? (
          <IconButton icon={FileText} label="Edit study set" onClick={() => open(entry.note.id)} />
        ) : (
          <button onClick={() => showAdd(true)}>
            <Plus size={16} />
            New set
          </button>
        )}
      </header>
      <div className="study-scroll">
        {entry && ready ? (
          <Practice
            entry={entry}
            key={entry.note.id + entry.note.modified}
            ids={ids ?? entry.deck.cards.map((_, i) => i)}
            grade={grade}
            progress={progress}
            exit={exit}
          />
        ) : (
          <div className="study-library">
            <div className="study-art">
              <GraduationCap size={23} />
              <h1>Study</h1>
              <p>
                {!entries.length
                  ? 'Make a set from a note, or write your own cards.'
                  : due
                    ? due + ' ' + (due === 1 ? 'card is' : 'cards are') + ' ready to review.'
                    : 'All caught up. Practice a set anytime.'}
              </p>
            </div>
            {!!entries.length && (
              <div className="study-filter">
                {(['all', 'flashcards', 'quiz'] as const).map((f) => (
                  <button key={f} onClick={() => pick(f)} aria-pressed={filter === f}>
                    {f === 'all' ? 'All sets' : f === 'quiz' ? 'Quizzes' : 'Flashcards'}
                  </button>
                ))}
              </div>
            )}
            {entries
              .filter((e) => filter === 'all' || filter === e.deck.kind)
              .map((e) => {
                const { deck, note } = e
                const flash = deck.kind === 'flashcards'
                const Icon = flash ? Layers3 : ListChecks
                const count = deck.cards.length
                const todo = dueList(e, progress).length
                return (
                  <div className="deck-row" key={note.id}>
                    <button disabled={!ready} onClick={() => start(e)}>
                      <Icon size={20} />
                      <span>
                        <strong>{title(note.path)}</strong>
                        <small>
                          {count} {flash ? 'card' : 'question'}
                          {count === 1 ? '' : 's'}
                          {flash ? ' · ' + (todo ? todo + ' due' : 'Reviewed') : ''}
                        </small>
                      </span>
                      <ChevronRight size={16} />
                    </button>
                    <IconButton
                      label={'Edit ' + title(note.path)}
                      icon={FileText}
                      onClick={() => open(note.id)}
                    />
                  </div>
                )
              })}
            <button className="study-create" onClick={() => showAdd(true)}>
              <Plus size={16} />
              Create a study set
            </button>
          </div>
        )}
      </div>
      {add && (
        <WriteSet
          close={() => showAdd(false)}
          hasSource={!!source}
          ask={ask}
          save={(name, deck) => {
            const id = book.create(
              'Study',
              name.replace(/\.tex$/i, '') + '.md',
              deckText(deck, source),
            )
            select(id)
            showAdd(false)
            notify('Saved in Study')
          }}
        />
      )}
    </main>
  )
}
