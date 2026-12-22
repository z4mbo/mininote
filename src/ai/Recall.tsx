import { useState, useRef, useEffect, useMemo, useLayoutEffect, type CSSProperties } from 'react'
import {
  ArrowRight,
  BookMarked,
  ArrowUpRight,
  ArrowUpLeft,
  Check,
  ChevronDown,
  ChevronLeft,
  LockKeyhole,
  Plus,
  Search,
  X,
} from 'lucide-react'
import type { Note } from '../core/model'
import { dirname, title } from '../core/paths'
import { literal } from '../core/markdown'
import { IconButton } from '../ui'
import { Artwork } from '../workspace/Covers'
import { Bookplate } from '../workspace/Bookplate'
import { message } from '../core/store'
import {
  findEvidence,
  passageQuestion,
  searchable,
  type Reading,
  type Evidence,
  type Purpose,
} from './evidence'
import { Ink } from './Ink'
import './recall.css'

type Props = {
  notes: Note[]
  vault: string
  provider?: string
  handoff: boolean
  question: string
  type: (question: string) => void
  browseSaved: () => void
  results?: Reading
  show: (next?: Reading) => void
  purpose: Purpose
  setPurpose: (p: Purpose) => void
  submit: (p: Purpose, items: Evidence[], offline: boolean) => void
  configure: () => void
  open: (id: string, terms?: string[]) => void
  warn: (error: string) => void
}
function Emphasis({ excerpt, hits }: Evidence) {
  if (!hits.length) return excerpt
  const pieces = excerpt.split(new RegExp('(' + hits.map(literal).join('|') + ')', 'giu'))
  return pieces.map((s, i) => (i % 2 ? <mark key={i}>{s}</mark> : s))
}

function Jacket({ note }: { note: Note }) {
  return note.cover ? (
    <Artwork id={note.cover} thumb y={note.coverY} />
  ) : (
    <Bookplate name={title(note.path)} />
  )
}

export function Recall({
  notes,
  vault,
  provider,
  handoff,
  question,
  type,
  results,
  browseSaved,
  show,
  purpose,
  setPurpose,
  submit,
  configure,
  open,
  warn,
}: Props) {
  const [looking, setLooking] = useState(false)
  const cancel = useRef<AbortController>(null)
  const field = useRef<HTMLTextAreaElement>(null)
  const root = useRef<HTMLDivElement>(null)
  const { library, examples } = useMemo(() => {
    const library = notes.filter(searchable).sort((a, b) => b.modified - a.modified)
    const examples = library.filter((n) => n.cover).slice(0, 5)
    for (const n of library) {
      if (examples.length >= 5) break
      if (!n.cover) examples.push(n)
    }
    return { library, examples }
  }, [notes])
  const suggestions = [...new Set(examples.slice(0, 3).map((n) => title(n.path)))]
  async function search(value: string) {
    const query = value.trim()
    cancel.current?.abort()
    if (!query) {
      field.current?.focus()
      return
    }
    const controller = new AbortController()
    cancel.current = controller
    setLooking(true)
    warn('')
    try {
      const found = await findEvidence(library, query, controller.signal)
      if (!controller.signal.aborted) {
        type(query)
        show({ question: query, found, selected: found.slice(0, 3).map((e) => e.note.id) })
        // The passages take focus, so a phone puts its keyboard away.
        root.current?.closest<HTMLElement>('.ai-scroll')?.focus({ preventScroll: true })
        root.current?.querySelector('.recall-reading')?.scrollTo(0, 0)
      }
    } catch (error) {
      if (!controller.signal.aborted) warn(message(error))
    } finally {
      if (controller === cancel.current) setLooking(false)
    }
  }
  useEffect(() => {
    if (!results && !matchMedia('(pointer:coarse)').matches) field.current?.focus()
    return () => cancel.current?.abort()
  }, [])
  useLayoutEffect(() => {
    const el = field.current!
    function grow() {
      el.style.height = 'auto'
      el.style.height = el.scrollHeight + 'px'
    }
    grow()
    const observer = new ResizeObserver(([entry]) => {
      if (!entry || entry.contentRect.width === width) return
      width = entry.contentRect.width
      grow()
    })
    let width = 0
    observer.observe(el.parentElement!)
    void document.fonts.ready.then(() => {
      if (el.isConnected) grow()
    })
    return () => observer.disconnect()
  }, [question, !!results])
  const picked = results?.found.filter((e) => results.selected.includes(e.note.id)) ?? []
  const stale = picked.some(
    (item) =>
      !notes.some(
        (n) =>
          n.id === item.note.id &&
          !n.trashed &&
          n.path === item.note.path &&
          n.text === item.note.text,
      ),
  )
  const saved = results?.saved
  const relevant = results && !!question.trim() && results.question === question.trim()
  const collect = purpose === 'collect'
  const practice = purpose === 'quiz' || purpose === 'flashcards'
  function edit(value: string) {
    cancel.current?.abort()
    type(value)
    if (saved) show({ ...results, question: value.trim() })
    warn('')
  }
  function clear() {
    edit('')
    if (!saved) show()
    field.current?.focus({ preventScroll: true })
    root.current?.querySelector('.recall-reading')?.scrollTo(0, 0)
  }
  return (
    <div ref={root} className={'recall-page' + (results ? ' ready' : '')}>
      <div className="recall-reading">
        {!results && (
          <div className="recall-intro">
            <div className="recall-fan" aria-hidden="true">
              {examples.map((_, i) => {
                const center = Math.floor(examples.length / 2)
                const n = examples[i === 0 ? center : i === center ? 0 : i]
                return (
                  <div
                    key={n.id}
                    style={
                      {
                        '--i': i - (examples.length - 1) / 2,
                        '--d': Math.abs(i - (examples.length - 1) / 2),
                      } as CSSProperties
                    }
                  >
                    <span>
                      <Jacket note={n} />
                    </span>
                  </div>
                )
              })}
            </div>
            <h2>Ask your vault</h2>
            <p>Find passages on this device. Choose which ones to use.</p>
          </div>
        )}
        {results && (
          <button className="recall-reset" onClick={saved ? browseSaved : clear}>
            <ChevronLeft size={15} />
            {saved ? 'Saved passages' : 'New question'}
          </button>
        )}
        <form
          className="recall-query"
          onSubmit={(e) => {
            e.preventDefault()
            if (!saved) void search(question)
          }}
        >
          {saved ? <BookMarked size={20} /> : <Search size={20} />}
          <textarea
            rows={1}
            aria-label="Ask your vault"
            enterKeyHint={saved ? 'done' : 'search'}
            onKeyDown={(e) => {
              const composing = e.nativeEvent.isComposing || e.keyCode === 229
              if (e.key === 'Enter' && !composing && !e.shiftKey) {
                e.preventDefault()
                if (saved) field.current?.blur()
                else if (!looking) void search(question)
              }
            }}
            placeholder={
              saved
                ? collect
                  ? 'Name this collection'
                  : 'What would you like to know?'
                : 'What are you looking for?'
            }
            maxLength={640}
            value={question}
            onChange={(e) => edit(e.target.value)}
            ref={field}
          />
          {question && (
            <IconButton icon={X} size={16} label="Clear vault question" onClick={clear} />
          )}
          {!saved && (
            <button
              type="submit"
              className="recall-submit"
              aria-label="Find passages"
              disabled={!question.trim() || looking}
            >
              <ArrowRight size={20} />
            </button>
          )}
        </form>
        {!results ? (
          <>
            <div className="recall-examples">
              {suggestions.map((name) => (
                <button key={name} onClick={() => void search(name)}>
                  <ArrowUpLeft size={13} />
                  <span>{name}</span>
                </button>
              ))}
            </div>
            <span className="recall-count">
              <LockKeyhole size={13} />
              {vault} · {library.length} {library.length === 1 ? 'note' : 'notes'}
            </span>
          </>
        ) : (
          <>
            <div className="recall-results" key={saved ? 'saved' : results.question}>
              <div className="recall-line" aria-live="polite">
                <h2>
                  {results.found.length
                    ? results.found.length + (results.found.length === 1 ? ' passage' : ' passages')
                    : 'No matching passages'}
                </h2>
                {!!results.found.length && (
                  <button
                    onClick={() =>
                      show({
                        ...results,
                        selected: picked.length ? [] : results.found.map((e) => e.note.id),
                      })
                    }
                  >
                    {picked.length ? 'Clear selection' : 'Select all'}
                  </button>
                )}
              </div>
              {!results.found.length && (
                <p>
                  Try a word from a title or a line you remember. Templates and study sets are left
                  out.
                </p>
              )}
              {results.found.map((result, i) => {
                const { note } = result
                const selected = picked.includes(result)
                const live = notes.find((n) => n.id === note.id && !n.trashed)
                const changed = !live || live.path !== note.path || live.text !== note.text
                return (
                  <article
                    key={note.id}
                    className={'recall-excerpt' + (selected ? ' selected' : '')}
                    style={{ '--wait': i * 48 + 'ms' } as CSSProperties}
                  >
                    <span className="recall-jacket">
                      {result.art ? (
                        <Artwork id={result.art} y={result.artY} thumb />
                      ) : (
                        <Jacket note={note} />
                      )}
                    </span>
                    <div>
                      <div className="recall-title">
                        <button
                          disabled={!live}
                          onClick={() => open(note.id, result.hits)}
                          title={'Open ' + note.path}
                        >
                          <span>{title(note.path)}</span>
                          <ArrowUpRight size={14} />
                        </button>
                        {dirname(note.path) && <small>{dirname(note.path)}</small>}
                      </div>
                      <p>
                        <Emphasis {...result} />
                      </p>
                      {changed && (
                        <small>
                          {saved
                            ? 'Source changed. Reopen Saved passages.'
                            : 'Source changed. Search again to refresh.'}
                        </small>
                      )}
                    </div>
                    <button
                      className="recall-check"
                      aria-label={'Include ' + note.path}
                      aria-pressed={selected}
                      title={selected ? 'Remove passage' : 'Include passage'}
                      onClick={() =>
                        show({
                          ...results,
                          selected: selected
                            ? results.selected.filter((id) => id !== note.id)
                            : [...results.selected, note.id],
                        })
                      }
                    >
                      {selected ? <Check size={16} /> : <Plus size={16} />}
                    </button>
                  </article>
                )
              })}
            </div>
          </>
        )}
      </div>
      {!!results?.found.length && (
        <div className="recall-base">
          <div className="recall-row">
            <label>
              <select
                value={purpose}
                aria-label="Use passages for"
                onChange={(e) => {
                  if (saved && question === passageQuestion(purpose, results.found.length))
                    edit(passageQuestion(e.target.value as Purpose, results.found.length))
                  setPurpose(e.target.value as Purpose)
                  warn('')
                }}
              >
                <option value="ask">Answer</option>
                <option value="collect">New note</option>
                <option value="flashcards">Flashcards</option>
                <option value="quiz">Quiz</option>
              </select>
              <ChevronDown size={14} />
            </label>
            <span aria-live="polite">
              {picked.length} <span>selected</span>
            </span>
            <button
              type="button"
              className="button primary"
              disabled={!picked.length || stale || !relevant}
              onClick={() => submit(purpose, picked, !provider && practice)}
            >
              {!collect && <Ink />}
              {collect
                ? 'Review note'
                : handoff
                  ? 'Prepare prompt'
                  : !provider
                    ? practice
                      ? 'Create locally'
                      : 'Connect AI'
                    : practice
                      ? 'Generate'
                      : 'Ask AI'}
            </button>
          </div>
          <div className="recall-disclosure">
            {saved && stale ? (
              <button onClick={browseSaved}>Reopen Saved passages to refresh</button>
            ) : saved && !relevant ? (
              <span>{collect ? 'Enter a title.' : 'Enter a question or instruction.'}</span>
            ) : stale || !relevant ? (
              <button onClick={() => void search(question)}>
                Search again to refresh passages
              </button>
            ) : collect ? (
              'Review the excerpts before saving.'
            ) : !provider ? (
              <span>{practice ? 'Built on this device.' : 'Search stays on this device.'}</span>
            ) : (
              <>
                {handoff
                  ? 'Copy selected passages for '
                  : saved
                    ? 'Send the question, titles and quotes to '
                    : 'Send the question, selected titles and passages to '}
                <button onClick={configure}>
                  {provider} <ChevronDown size={11} />
                </button>
              </>
            )}
            {provider && practice && (
              <button
                disabled={!picked.length || stale || !relevant}
                onClick={() => submit(purpose, picked, true)}
              >
                Use locally
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
