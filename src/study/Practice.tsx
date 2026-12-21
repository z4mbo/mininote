import {
  lazy,
  Suspense,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
} from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronLeft,
  FilePenLine,
  Layers,
  RotateCcw,
  X,
} from 'lucide-react'
import { Ink } from '../ai/Ink'
import { IconButton } from '../ui'
import { title } from '../core/paths'
import type { WorkspaceActions } from '../workspace/types'
import { cardId, delayLabel, schedule, type Grade } from './decks'
import { library, quantity, type Session, type Prompt } from './planner'
import { Pond } from './Pond'
import { Horizon } from './Horizon'
import { StudyText } from './StudyText'

const StudyHelp = lazy(() => import('./StudyHelp').then((m) => ({ default: m.StudyHelp })))
const grades: Grade[] = ['again', 'hard', 'good', 'easy']

function Flashcard({
  question,
  answer,
  reveal,
  show,
  grade,
}: {
  question: string
  answer: string
  reveal: boolean
  show: (v: boolean) => void
  grade: (v: Grade) => void
}) {
  const gesture = useRef<{ x: number; y: number; id: number } | undefined>(undefined)
  const dragged = useRef(false)
  function move(e: PointerEvent<HTMLButtonElement>) {
    const from = gesture.current
    if (!from || e.pointerId !== from.id) return
    const dx = e.clientX - from.x,
      dy = e.clientY - from.y
    if (!dragged.current && (Math.abs(dx) < 9 || Math.abs(dy) > Math.abs(dx))) return
    dragged.current = true
    const el = e.currentTarget
    const distance = Math.min(115, Math.max(-115, dx * 0.7))
    el.style.setProperty('--shift', distance + 'px')
    el.style.setProperty('--tilt', distance * 0.049 + 'deg')
    el.dataset.direction = Math.abs(dx) < 65 ? '' : dx < 0 ? 'again' : 'good'
  }
  function finish(e: PointerEvent<HTMLButtonElement>) {
    if (gesture.current?.id !== e.pointerId) return
    const dir = e.currentTarget.dataset.direction
    gesture.current = undefined
    e.currentTarget.style.removeProperty('--shift')
    e.currentTarget.style.removeProperty('--tilt')
    delete e.currentTarget.dataset.direction
    if (e.type === 'pointerup' && (dir === 'again' || dir === 'good')) grade(dir)
  }
  const visible = reveal ? answer : question
  const phrase =
    /^([\p{Script=Han}\p{Script=Katakana}\p{Script=Hiragana}ー。！？、\s]+) · (.+)$/u.exec(answer)
  return (
    <div className="card-stack">
      <button
        className={'study-card ' + (reveal ? 'flipped' : '')}
        onPointerDown={(e) => {
          dragged.current = false
          if (!reveal || !e.isPrimary || e.button !== 0) return
          gesture.current = { x: e.clientX, y: e.clientY, id: e.pointerId }
          e.currentTarget.setPointerCapture(e.pointerId)
        }}
        onPointerMove={move}
        onPointerUp={finish}
        onPointerCancel={finish}
        onClick={(e) => {
          if (!dragged.current || !e.detail) show(!reveal)
          dragged.current = false
        }}
      >
        <span className="card-face" aria-hidden={reveal}>
          <Horizon question={question} />
          <small>Question</small>
          <span className="sr-only">Show answer</span>
          <span className={question.length > 96 ? 'long' : ''}>
            <StudyText text={question} />
          </span>
        </span>
        <span className="card-face card-back" aria-hidden={!reveal}>
          <Horizon question={question} />
          <small>Answer</small>
          <span className="sr-only">Hide answer</span>
          {phrase ? (
            <span className="pronunciation">
              <span lang="ja">{phrase[1]}</span>
              <em>{phrase[2]}</em>
            </span>
          ) : (
            <span className={answer.length > 96 ? 'long' : ''}>
              <StudyText text={answer} />
            </span>
          )}
          <i className="swipe-hint" aria-hidden="true" />
        </span>
      </button>
      <div role="status" className="sr-only">
        {visible}
      </div>
    </div>
  )
}

type PracticeProps = Pick<WorkspaceActions, 'book' | 'open'> & {
  session: Session
  exit: () => void
  saveMistakes: (items: Prompt[]) => void
}
export function Practice({ session, book, exit, open, saveMistakes }: PracticeProps) {
  const [help, request] = useState<'read' | 'explain'>()
  const [step, advance] = useState(0)
  const [reveal, show] = useState(false)
  const [choice, choose] = useState<number>()
  const [order, reorder] = useState(session.items)
  const [missed, miss] = useState<Prompt[]>([])
  const scroll = useRef<HTMLDivElement>(null)
  const cont = useRef<HTMLButtonElement>(null)
  const item = order[step]
  const card = item?.card
  const quiz = 'choices' in order[0].card
  const { notes } = book.state()
  const notesById = useMemo(
    () => new Map(notes.filter((n) => !n.trashed).map((n) => [n.id, n])),
    [notes],
  )
  const note = notesById.get((item ?? order[0]).noteId)
  const current = useMemo(() => (note ? library([note], notes)[0] : undefined), [note, notes])
  const changed = !!item && (!current || !current.deck.cards.some((c) => cardId(c) === item.key))
  const source = current?.sources[0]
  function select(index: number) {
    if (
      changed ||
      !card ||
      !('choices' in card) ||
      choice !== undefined ||
      index < 0 ||
      index >= card.choices.length
    )
      return
    choose(index)
    book.review(item.noteId, item.key, index === card.correct ? 'good' : 'again')
    if (index !== card.correct) miss((a) => [...a, item])
  }
  function next(g?: Grade) {
    if (!card || changed) return
    if ('choices' in card) {
      if (choice === undefined) return
    } else if (g) {
      book.review(item.noteId, item.key, g)
      if (g === 'again') miss((a) => [...a, item])
    } else return
    request(undefined)
    advance((n) => n + 1)
    choose(undefined)
    show(false)
  }
  function retry() {
    reorder(missed.length ? missed : session.items)
    advance(0)
    miss([])
    choose(undefined)
    show(false)
  }
  useLayoutEffect(() => {
    scroll.current?.scrollTo(0, 0)
    scroll.current?.focus({ preventScroll: true })
  }, [step])
  useEffect(() => {
    if (choice !== undefined) {
      cont.current?.focus({ preventScroll: true })
      cont.current?.scrollIntoView({ block: 'nearest' })
    }
  }, [choice])
  useLayoutEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        !card ||
        changed ||
        e.defaultPrevented ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        e.repeat ||
        e.isComposing ||
        document.querySelector('dialog[open]')
      )
        return
      if (e.key === ' ' || e.key === 'Enter') {
        if (
          (e.target as HTMLElement)?.closest('button') &&
          (e.key === 'Enter' || !(e.target as HTMLElement).closest('.study-card'))
        )
          return
        if (quiz && choice !== undefined) next()
        else if (!quiz) show(!reveal)
        else return
      } else if (/^[1-9]$/.test(e.key) || (quiz && /^[a-z]$/i.test(e.key))) {
        const index = /^\d$/.test(e.key)
          ? Number(e.key) - 1
          : e.key.toUpperCase().charCodeAt(0) - 65
        if (quiz) select(index)
        else if (reveal && grades[index]) next(grades[index])
        else return
      } else return
      e.preventDefault()
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  })
  const name = note ? title(note.path) : 'Study'
  const done = order.length - missed.length
  return (
    <>
      <header>
        <button onClick={exit}>
          <ChevronLeft size={17} />
          Study
        </button>
        <strong>{session.daily ? (quiz ? 'Quiz review' : 'Daily review') : name}</strong>
        {note ? (
          <IconButton icon={FilePenLine} label="Edit study set" onClick={() => open(note.id)} />
        ) : (
          <span />
        )}
      </header>
      <div className="study-scroll study-stage" ref={scroll} tabIndex={-1}>
        {changed ? (
          <div className="study-finish" role="status">
            <h1>This set changed</h1>
            <p>Open the updated set to continue. Earlier grades are saved.</p>
            <button className="button primary" onClick={exit}>
              Back to Study
            </button>
          </div>
        ) : !card ? (
          <div className="study-finish">
            <Pond />
            <h1 aria-live="polite">
              {quiz ? done + ' of ' + order.length + ' correct' : 'Session complete'}
            </h1>
            <p>
              {quiz
                ? missed.length
                  ? quantity(missed.length, 'question') + ' to revisit.'
                  : 'You answered every question correctly.'
                : quantity(order.length, 'card') +
                  ' reviewed. ' +
                  (missed.length
                    ? missed.length + ' to revisit.'
                    : 'Your next reviews are scheduled.')}
            </p>
            <div className="study-outcomes">
              <button className="button primary" onClick={exit}>
                Done <Check />
              </button>
              <button className="button" onClick={retry}>
                <RotateCcw />
                {missed.length ? 'Retry missed' : 'Practice again'}
              </button>
            </div>
            {quiz && missed.length > 0 && (
              <div className="study-missed">
                <button className="study-make" onClick={() => saveMistakes(missed)}>
                  <Layers size={16} />
                  Make flashcards from mistakes <ArrowRight size={16} />
                </button>
                {missed.map(
                  ({ card }, i) =>
                    'choices' in card && (
                      <article key={i}>
                        <h2>
                          <StudyText text={card.question} />
                        </h2>
                        <p>
                          <strong>
                            <StudyText text={card.choices[card.correct]} />
                          </strong>{' '}
                          <StudyText text={card.explanation} />
                        </p>
                      </article>
                    ),
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="practice">
            <h1 className="sr-only">{name}</h1>
            <div className="practice-label">
              <span>{session.daily ? name : quiz ? 'Quiz' : 'Flashcards'}</span>
              <span>
                {step + 1} / {order.length}
              </span>
            </div>
            <div className="progress-track" aria-hidden="true">
              {order.length <= 28 ? (
                order.map((_, i) => <i key={i} className={i <= step ? 'complete' : ''} />)
              ) : (
                <div style={{ width: (100 * (step + 1)) / order.length + '%' }} />
              )}
            </div>
            <div className="practice-step" key={step}>
              {'answer' in card ? (
                <>
                  <Flashcard
                    {...{
                      question: card.question,
                      answer: card.answer,
                      reveal,
                      show,
                      grade: next,
                    }}
                  />
                  {reveal ? (
                    <div className="score-row">
                      {grades.map((g, index) => (
                        <button onClick={() => next(g)} key={g} title={String(index + 1)}>
                          <span>
                            {g[0].toUpperCase() + g.slice(1)}
                            <kbd>{index + 1}</kbd>
                          </span>
                          <small>{delayLabel(schedule(note?.reviews?.[item.key], g))}</small>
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
                  <h2 aria-live="polite">
                    <StudyText text={card.question} />
                  </h2>
                  {card.choices.map((answer, k) => (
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
                      onClick={() => select(k)}
                    >
                      <span>{String.fromCharCode(65 + k)}</span>
                      <span>
                        <StudyText text={answer} />
                      </span>
                      {choice !== undefined && k === card.correct && <Check size={17} />}
                      {choice === k && k !== card.correct && <X size={17} />}
                    </button>
                  ))}
                  {choice !== undefined && (
                    <div className="explanation" role="status">
                      <p>
                        <strong>{choice === card.correct ? 'Correct.' : 'Not quite.'}</strong>{' '}
                        <StudyText text={card.explanation} />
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
            {reveal && <p className="study-gesture">Swipe left for Again or right for Good</p>}
            {note && current && (reveal || choice !== undefined) && (
              <div className="study-reference">
                {source && (
                  <button className="study-source" onClick={() => request('read')}>
                    <span>From {title(source.path)}</span> <ArrowUpRight size={14} />
                  </button>
                )}
                <button className="study-explain" onClick={() => request('explain')}>
                  <Ink />
                  Study with AI
                </button>
                {help && (
                  <Suspense fallback={null}>
                    <StudyHelp
                      {...{ book, open, item, choice, set: note, sources: current.sources }}
                      showSource={help === 'read'}
                      close={() => request(undefined)}
                    />
                  </Suspense>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </>
  )
}
