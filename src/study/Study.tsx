import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowRight,
  CalendarDays,
  ChevronRight,
  FilePenLine,
  Plus,
  RotateCcw,
  Search,
  X,
} from 'lucide-react'
import { IconButton } from '../ui'
import type { Note } from '../core/model'
import { title } from '../core/paths'
import type { Task } from '../ai/tasks'
import type { WorkspaceActions } from '../workspace/types'
import { Ink } from '../ai/Ink'
import { Artwork } from '../workspace/Covers'
import { Bookplate } from '../workspace/Bookplate'
import { deckText } from './decks'
import {
  dailySession,
  dueDate,
  library,
  mistakeCards,
  plan,
  quantity,
  type Plan,
  type Session,
  type Prompt,
} from './planner'
import { Pond } from './Pond'
import { WriteSet } from './WriteSet'
import { Practice } from './Practice'
import './study.css'

type Props = WorkspaceActions & {
  covered?: boolean
  initial: string
  ask: (task: Task) => void
  source?: Note
}

function Week({ week }: { week: ReturnType<typeof plan>['week'] }) {
  const max = Math.max(1, ...week.map((d) => d.count))
  return (
    <section className="study-week" aria-label="Review schedule">
      <div>
        <h2>Coming up</h2>
        <p>Cards by due date, including overdue cards today.</p>
      </div>
      <ol>
        {week.map(({ start, count }, i) => (
          <li
            key={start}
            aria-label={
              new Date(start).toLocaleDateString('en', {
                weekday: 'long',
                month: 'short',
                day: 'numeric',
              }) +
              ', ' +
              quantity(count, 'card')
            }
          >
            <span>{count || '–'}</span>
            <span className="day-mark" style={{ height: Math.max(2, (count / max) * 43) + 'px' }} />
            <span>
              {i === 0 ? 'Today' : new Date(start).toLocaleDateString('en', { weekday: 'short' })}
            </span>
          </li>
        ))}
      </ol>
    </section>
  )
}

function DeckRow({
  set,
  now,
  start,
  open,
}: {
  set: Plan
  now: number
  start: (session: Session) => void
  open: Props['open']
}) {
  const { note, deck, items, due, sources, missed, correct } = set
  const art = note.cover ? note : sources.find((n) => n.cover)
  const flash = deck.kind === 'flashcards'
  const name = title(note.path)
  const status = flash
    ? due.length
      ? due.length + ' due'
      : set.next
        ? 'Next ' + dueDate(set.next, now)
        : 'Reviewed'
    : correct || missed.length
      ? correct + ' correct' + (missed.length ? ' · ' + missed.length + ' to revisit' : '')
      : ''
  return (
    <div className="deck-row">
      <button className="deck-start" onClick={() => start({ items: due.length ? due : items })}>
        <span aria-hidden="true" className={'deck-print ' + (flash ? 'stack' : 'sheet')}>
          <span>
            {art?.cover ? (
              <Artwork id={art.cover} thumb y={art.coverY} />
            ) : (
              <Bookplate name={name} />
            )}
          </span>
        </span>
        <span className="deck-name">
          <strong>{name}</strong>
          <small>
            {quantity(items.length, flash ? 'card' : 'question')}
            {status && (
              <>
                {' '}
                · <span>{status}</span>
              </>
            )}
          </small>
        </span>
        <ChevronRight className="deck-chevron" size={16} />
      </button>
      {missed.length > 0 && (
        <IconButton
          icon={RotateCcw}
          label={'Retry missed in ' + name}
          onClick={() => start({ items: missed })}
        />
      )}
      <IconButton icon={FilePenLine} label={'Edit ' + name} onClick={() => open(note.id)} />
    </div>
  )
}

// A stable ref callback: it runs when the heading mounts, never on a render.
const arrive = (heading: HTMLElement | null) => heading?.focus({ preventScroll: true })
function firstSession(notes: Note[], initial: string) {
  const note = initial && notes.find((n) => n.id === initial && !n.trashed)
  if (!note) return
  const set = plan(library([note]), Date.now()).sets[0]
  if (set) return { items: set.items }
}

export function Study({ book, covered, source, open, ask, initial, notify, safe }: Props) {
  const { notes } = book.state()
  const [session, start] = useState<Session | undefined>(() => firstSession(notes, initial))
  const [add, showAdd] = useState(false)
  const [filter, pick] = useState<'all' | 'flashcards' | 'quiz'>('all')
  const [search, showSearch] = useState(false)
  const [query, find] = useState('')
  const [limit, more] = useState(40)
  const [forecast, toggleForecast] = useState(false)
  const [now, tick] = useState(Date.now)
  const entries = useMemo(() => (session ? [] : library(notes)), [session, notes])
  const { sets, total, week, next, missed } = useMemo(() => plan(entries, now), [entries, now])
  const text = query.toLocaleLowerCase().trim()
  const results = sets.filter(
    (s) =>
      (filter === 'all' || filter === s.deck.kind) &&
      (!text ||
        s.note.path.toLocaleLowerCase().includes(text) ||
        s.note.text.toLocaleLowerCase().includes(text)),
  )
  useEffect(() => {
    if (session) return
    const refresh = () => tick(Date.now())
    const timer = setTimeout(
      refresh,
      Math.min(60000, Math.max(10, (next ?? Infinity) - Date.now() + 10)),
    )
    window.addEventListener('focus', refresh)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('focus', refresh)
    }
  }, [now, next, session])
  function exit() {
    tick(Date.now())
    start(undefined)
  }
  function resetSearch() {
    showSearch(false)
    find('')
  }
  function saveMistakes(prompts: Prompt[]) {
    safe(() => {
      const cards = mistakeCards(prompts)
      const ids = new Set(prompts.map((p) => p.noteId))
      const sources = notes.filter((n) => ids.has(n.id) && !n.trashed)
      if (!cards.cards.length || !sources.length) throw Error('The original quiz is unavailable.')
      const name = sources.length === 1 ? title(sources[0].path).replace(/ · Quiz$/i, '') : 'Quiz'
      const id = book.create(
        'Study',
        name.slice(0, 94) + ' · Review.md',
        deckText(cards, undefined, sources),
      )
      notify('Saved ' + quantity(cards.cards.length, 'flashcard') + ' in Study')
      start(firstSession(book.state().notes, id))
    })
  }
  const page = useRef<HTMLDivElement>(null)
  // The page is centred. Pin its top before its height changes, or the tab
  // just pressed would move away from the pointer.
  function pin() {
    page.current!.style.marginTop = getComputedStyle(page.current!).marginTop
  }
  useEffect(() => {
    const unpin = () => page.current?.style.removeProperty('margin-top')
    window.addEventListener('resize', unpin)
    return () => window.removeEventListener('resize', unpin)
  }, [])
  const newSet = () => showAdd(true)
  const hasDue = total > 0
  const count = total || missed
  const practice = () => start(dailySession(sets, hasDue ? 'due' : 'missed'))
  return (
    <main className="study-view" aria-label="Study" inert={covered}>
      {session ? (
        <Practice
          key={session.items[0].noteId + Boolean(session.daily)}
          {...{ session, book, open, exit, saveMistakes }}
        />
      ) : (
        <>
          <header>
            <button onClick={newSet}>
              <Plus size={16} />
              New set
            </button>
          </header>
          <div className="study-scroll">
            <div className="study-library" ref={page}>
              <div className="study-intro">
                <Pond />
                <div className="study-today">
                  <time dateTime={new Date(now).toISOString()}>
                    {new Date(now).toLocaleDateString('en', {
                      weekday: 'long',
                      day: 'numeric',
                      month: 'long',
                    })}
                  </time>
                  <h1 ref={arrive} tabIndex={-1}>
                    Study
                  </h1>
                  {count > 0 ? (
                    <button className="button primary study-go" onClick={practice}>
                      {hasDue
                        ? 'Review ' + quantity(count, 'card')
                        : 'Retry ' + quantity(count, 'question')}
                      <ArrowRight />
                    </button>
                  ) : !sets.length ? (
                    <>
                      <p>Turn a note into flashcards or a quiz, or write your own cards.</p>
                      <button className="button primary study-go" onClick={newSet}>
                        Make a set
                        <ArrowRight />
                      </button>
                    </>
                  ) : (
                    <p>
                      {next
                        ? 'All caught up. Next review ' + dueDate(next, now) + '.'
                        : 'Pick a quiz to begin.'}
                    </p>
                  )}
                </div>
              </div>
              {sets.length > 0 && (
                <>
                  <div className="study-filter" onClickCapture={pin}>
                    {search ? (
                      <label className="study-search">
                        <Search size={16} />
                        <input
                          autoFocus
                          aria-label="Search sets"
                          placeholder="Search sets and questions…"
                          value={query}
                          onChange={(e) => {
                            find(e.target.value)
                            more(40)
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Escape') {
                              e.preventDefault()
                              e.stopPropagation()
                              resetSearch()
                            }
                          }}
                        />
                      </label>
                    ) : (
                      (['all', 'flashcards', 'quiz'] as const).map((f) => (
                        <button
                          key={f}
                          onClick={() => {
                            pick(f)
                            more(40)
                          }}
                          aria-pressed={filter === f}
                        >
                          {f === 'all' ? 'All sets' : f === 'quiz' ? 'Quizzes' : 'Flashcards'}
                        </button>
                      ))
                    )}
                    <span className="study-tools">
                      <IconButton
                        label={search ? 'Close set search' : 'Find a set'}
                        icon={search ? X : Search}
                        onClick={
                          search
                            ? resetSearch
                            : () => {
                                pick('all')
                                showSearch(true)
                              }
                        }
                      />
                      <IconButton
                        icon={CalendarDays}
                        label="Review schedule"
                        aria-expanded={forecast}
                        onClick={() => toggleForecast(!forecast)}
                      />
                    </span>
                  </div>
                  {forecast && <Week week={week} />}
                  {results.slice(0, limit).map((set) => (
                    <DeckRow key={set.note.id} {...{ set, now, start, open }} />
                  ))}
                  {results.length > limit && (
                    <button className="study-more" onClick={() => more(limit + 40)}>
                      Show more sets
                    </button>
                  )}
                  {!results.length && (
                    <p className="study-empty">
                      {text
                        ? 'No sets match that search.'
                        : filter === 'quiz'
                          ? 'No quizzes yet. Make one from a note.'
                          : 'No flashcards yet. Turn a note into a study set.'}
                    </p>
                  )}
                </>
              )}
              {source && !sets.some((s) => s.note.id === source.id) && (
                <div className="study-from" aria-label="Make a study set with AI" role="group">
                  <p>
                    <Ink /> From <strong>{title(source.path)}</strong>
                  </p>
                  <div>
                    <button onClick={() => ask('flashcards')}>
                      Make flashcards <ArrowRight />
                    </button>
                    <button onClick={() => ask('quiz')}>
                      Make a quiz <ArrowRight />
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </>
      )}
      {add && (
        <WriteSet
          close={() => showAdd(false)}
          hasSource={!!source && !sets.some((s) => s.note.id === source.id)}
          ask={ask}
          save={(name, deck) => {
            const id = book.create(
              'Study',
              name.replace(/\.tex$/i, '') + '.md',
              deckText(deck, source),
            )
            start(firstSession(book.state().notes, id))
            showAdd(false)
            notify('Saved in Study')
          }}
        />
      )}
    </main>
  )
}
