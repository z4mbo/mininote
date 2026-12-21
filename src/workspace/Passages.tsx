import { useLayoutEffect, useMemo, useState, useRef, useEffect, useDeferredValue } from 'react'
import {
  ArrowDown,
  ArrowUpRight,
  BookOpen,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Layers,
  Lightbulb,
  ListChecks,
  ListFilter,
  Search,
  X,
} from 'lucide-react'
import type { Note } from '../core/model'
import { title } from '../core/paths'
import { savedPassages, type SavedPassage } from '../core/quotes'
import { modelText, passageQuestion, type PassageSelection, type Purpose } from '../ai/evidence'
import { Ink } from '../ai/Ink'
import { NoteIcon } from './Sidebar'
import { Artwork } from './Covers'
import { Dialog, IconButton, mod } from '../ui'
import { BookmarkArt } from '../BookmarkArt'
import './passages.css'

type Props = {
  notes: Note[]
  active?: string
  restore?: PassageSelection
  close: () => void
  open: (id: string) => void
  reveal: (target: Note, section: string | undefined, excerpt: string) => void
  usePassages: (value: PassageSelection) => void
}

const choices = 6
const limit = 60
const date = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
function fold(text: string) {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
}
function matches(item: SavedPassage, q: string) {
  if (!q) return true
  return [item.note.path, item.origin?.path, item.target, item.text, item.thought].some(
    (s) => s && fold(s).includes(q),
  )
}
function sourceTitle(item: SavedPassage) {
  return item.origin ? title(item.origin.path) : 'Source unavailable'
}
function labelOf(target: string) {
  const key = target.split('#')[1] ?? ''
  try {
    return decodeURIComponent(key)
  } catch {
    return key
  }
}
function ribbon(row?: SavedPassage) {
  return (
    <BookmarkArt>
      <Artwork id={row?.origin?.cover ?? row?.note.cover ?? 'inokashira'} thumb />
    </BookmarkArt>
  )
}
export default function Passages({
  notes,
  active,
  restore,
  open,
  reveal,
  close,
  usePassages,
}: Props) {
  const all = useMemo(() => savedPassages(notes), [notes])
  const [query, search] = useState('')
  const [source, filter] = useState('')
  const [reading, choose] = useState(restore?.reading.selected[0] ?? active ?? '')
  const [listing, browse] = useState(!!restore)
  const [picked, select] = useState<string[] | null>(
    () =>
      restore?.reading.selected.filter((id) => all.some((entry) => entry.note.id === id)) ?? null,
  )
  const [notice, warn] = useState('')
  const [shown, expand] = useState(limit)
  const deferred = useDeferredValue(query)
  const touch = useRef<{ x: number; y: number }>(null)
  const preview = useRef<HTMLElement>(null)
  const [more, setMore] = useState(false)
  const list = useRef<HTMLDivElement>(null)
  const searchField = useRef<HTMLInputElement>(null)
  const origins = useMemo(() => {
    const map = new Map<string, Note>()
    for (const entry of all) if (entry.origin) map.set(entry.origin.id, entry.origin)
    return [...map.values()].sort((a, b) => a.path.localeCompare(b.path))
  }, [all])
  const origin = origins.find((n) => n.id === source)
  const available = useMemo(() => {
    const q = fold(deferred.trim())
    return all.filter((row) => (!origin || row.origin?.id === origin.id) && matches(row, q))
  }, [all, origin, deferred])
  const at = Math.max(
    0,
    available.findIndex((row) => row.note.id === reading),
  )
  const row = available[at]
  const selected = picked ? all.filter((r) => picked.includes(r.note.id)) : row ? [row] : []
  const showing = Math.max(shown, Math.ceil((at + 1) / limit) * limit)
  const indexVisible = listing || !row
  const heading = row && labelOf(row.target)
  const attribution = row ? sourceTitle(row) + (heading && row.origin ? ' · ' + heading : '') : ''
  function turn(i: number) {
    const next = available[i]
    if (!next) return
    choose(next.note.id)
    warn('')
  }
  useEffect(() => {
    const item = list.current?.querySelector('[aria-current=true]')
    item?.scrollIntoView({ block: 'nearest', behavior: 'instant' })
  }, [row?.note.id, listing])
  useLayoutEffect(() => {
    const paper = preview.current
    if (!paper) return
    function measure() {
      if (paper) setMore(paper.scrollHeight - paper.scrollTop > paper.clientHeight + 3)
    }
    const observer = new ResizeObserver(measure)
    observer.observe(paper)
    paper.addEventListener('scroll', measure, { passive: true })
    measure()
    return () => {
      observer.disconnect()
      paper.removeEventListener('scroll', measure)
    }
  }, [row?.note, listing])
  function toggle(id: string) {
    warn('')
    if (!picked) return
    const next = selected.map((item) => item.note.id)
    if (next.includes(id)) select(next.filter((key) => key !== id))
    else if (next.length < choices) select([...next, id])
    else warn('Choose up to six passages at a time.')
  }
  function stage(purpose: Purpose) {
    const found = selected.map((item) => ({
      note: item.note,
      art: item.origin?.cover,
      artY: item.origin?.coverY,
      excerpt: modelText(item.text).trim(),
      hits: [],
    }))
    if (!found.length) return
    if (found.some((item) => !item.excerpt)) return warn('Choose a passage with readable text.')
    if (found.reduce((length, item) => length + item.excerpt.length, 0) > 26000)
      return warn('Select less text, up to 26,000 characters in total.')
    usePassages({
      purpose,
      reading: {
        saved: true,
        question:
          restore?.purpose === purpose &&
          restore.reading.question &&
          restore.reading.question !==
            passageQuestion(restore.purpose, restore.reading.found.length)
            ? restore.reading.question
            : passageQuestion(purpose, found.length),
        found,
        selected: found.map((item) => item.note.id),
      },
    })
  }
  function reset() {
    choose('')
    expand(limit)
    warn('')
    if (list.current) list.current.scrollTop = 0
  }
  return (
    <Dialog
      title="Saved passages"
      className={'passage-book' + (indexVisible ? ' browsing' : '')}
      close={close}
    >
      {!all.length ? (
        <div className="passage-empty">
          {ribbon()}
          <h3>Keep a line you love.</h3>
          <p>
            Select words in a note and choose <strong>Save a passage</strong> or press{' '}
            <kbd>{mod}Alt+H</kbd>. Each passage is a Markdown note with a link back to its source.
          </p>
          <button className="button primary" onClick={close}>
            Back to notes
          </button>
        </div>
      ) : (
        <section
          className="passage-library"
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey)
              return
            if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement)
              return
            if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
              e.preventDefault()
              turn(at + (e.key === 'ArrowRight' ? 1 : -1))
            }
          }}
        >
          <div className="passage-index">
            <label className="passage-find">
              <Search size={16} />
              <input
                ref={searchField}
                data-focus={matchMedia('(pointer:coarse)').matches ? undefined : ''}
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing) return
                  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                    e.preventDefault()
                    turn(at + (e.key === 'ArrowDown' ? 1 : -1))
                  }
                  if (e.key === 'Enter' && row) {
                    e.preventDefault()
                    browse(false)
                    requestAnimationFrame(() => preview.current?.focus({ preventScroll: true }))
                  }
                }}
                placeholder="Search passages"
                aria-label="Search passages"
                value={query}
                onChange={(e) => {
                  search(e.target.value)
                  reset()
                }}
              />
              {query && (
                <IconButton
                  icon={X}
                  size={14}
                  label="Clear search"
                  onClick={() => {
                    search('')
                    reset()
                    searchField.current?.focus()
                  }}
                />
              )}
            </label>
            <div className="passage-filter">
              <label>
                <span>{origin ? title(origin.path) : 'All sources'}</span>
                <ChevronDown size={14} />
                <select
                  aria-label="Filter by source"
                  value={origin?.id ?? ''}
                  onChange={(e) => {
                    filter(e.target.value)
                    reset()
                  }}
                >
                  <option value="">All sources</option>
                  {origins.map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.path}
                    </option>
                  ))}
                </select>
              </label>
              <span>{picked ? selected.length + ' selected' : available.length}</span>
            </div>
            <div className="passage-entries" ref={list} role="group" aria-label="Passage index">
              {available.slice(0, showing).map((entry, i) => {
                const { note } = entry
                const selected = picked?.includes(note.id)
                return (
                  <div key={note.id} className="passage-line">
                    {picked && (
                      <button
                        className="passage-pick"
                        aria-pressed={selected}
                        aria-label={'Include ' + note.path}
                        onClick={() => toggle(note.id)}
                      >
                        <span>{selected && <Check size={12} />}</span>
                      </button>
                    )}
                    <button
                      className="passage-row"
                      aria-current={row === entry}
                      onClick={() => {
                        turn(i)
                        browse(false)
                      }}
                      title={note.path}
                    >
                      {!picked && <NoteIcon n={entry.origin ?? entry.note} />}
                      <span className="passage-summary">
                        <span>{title(note.path)}</span>
                        <small>{sourceTitle(entry)}</small>
                      </span>
                    </button>
                  </div>
                )
              })}
              {available.length > showing && (
                <button className="passage-more" onClick={() => expand(showing + limit)}>
                  Show more
                </button>
              )}
              {!row && (
                <div className="passage-none">
                  <p>No matching passages.</p>
                  <button
                    className="button"
                    onClick={() => {
                      filter('')
                      search('')
                      reset()
                    }}
                  >
                    Clear filters
                  </button>
                </div>
              )}
            </div>
          </div>
          {row ? (
            <div className="passage-reader">
              <div className="passage-nav">
                <button className="passage-browse" onClick={() => browse(true)}>
                  <ListFilter size={16} /> Browse
                </button>
                <span aria-live="polite">
                  {picked ? selected.length + ' selected' : at + 1 + ' of ' + available.length}
                </span>
                <IconButton
                  label="Previous passage"
                  icon={ChevronLeft}
                  onClick={() => turn(at - 1)}
                  disabled={at === 0}
                />
                <IconButton
                  label="Next passage"
                  icon={ChevronRight}
                  onClick={() => turn(at + 1)}
                  disabled={at === available.length - 1}
                />
              </div>
              <div
                className="passage-leaf"
                key={row.note.id}
                onTouchStart={(e) => {
                  const t = e.touches[0]
                  touch.current = e.touches.length === 1 ? { x: t.clientX, y: t.clientY } : null
                }}
                onTouchEnd={(e) => {
                  const point = touch.current
                  touch.current = null
                  if (!point || !window.getSelection()?.isCollapsed) return
                  const t = e.changedTouches[0]
                  const dx = t.clientX - point.x
                  if (Math.abs(dx) > 55 && Math.abs(dx) > 1.65 * Math.abs(t.clientY - point.y))
                    turn(at + (dx < 0 ? 1 : -1))
                }}
                onTouchCancel={() => {
                  touch.current = null
                }}
              >
                {ribbon(row)}
                <article ref={preview} tabIndex={0} aria-label="Passage preview">
                  <div className="passage-kicker">{date.format(row.note.modified)}</div>
                  <h3 dir="auto">{title(row.note.path)}</h3>
                  <blockquote dir="auto">{row.text}</blockquote>
                  <button
                    type="button"
                    className="passage-attribution"
                    disabled={!row.origin}
                    aria-label={row.origin ? 'Read in ' + attribution : 'Source unavailable'}
                    title={row.origin?.path ?? 'The linked note could not be found in this vault.'}
                    onClick={() => {
                      if (row.origin) reveal(row.origin, row.target.split('#')[1], row.text)
                    }}
                  >
                    <span>{attribution}</span>
                    {row.origin && <ArrowUpRight size={14} />}
                  </button>
                  {row.thought && <p dir="auto">{modelText(row.thought)}</p>}
                </article>
                <div className="passage-open">
                  <button onClick={() => open(row.note.id)}>
                    <BookOpen size={15} /> Open note
                  </button>
                  {more && (
                    <IconButton
                      label="Read more"
                      size={16}
                      icon={ArrowDown}
                      onClick={() => {
                        const el = preview.current
                        if (el)
                          el.scrollBy({
                            top: el.clientHeight * 0.8,
                            behavior: matchMedia('(prefers-reduced-motion: reduce)').matches
                              ? 'instant'
                              : 'smooth',
                          })
                      }}
                    />
                  )}
                  {picked && (
                    <button
                      aria-pressed={picked.includes(row.note.id)}
                      onClick={() => toggle(row.note.id)}
                    >
                      {picked.includes(row.note.id) ? (
                        <>
                          <Check size={14} /> Included
                        </>
                      ) : (
                        'Include'
                      )}
                    </button>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="passage-quiet" aria-hidden="true">
              {ribbon()}
            </div>
          )}
          <div className="passage-actions">
            <div className="passage-mode">
              <button
                aria-pressed={!!picked}
                onClick={() => {
                  warn('')
                  select(picked ? null : row ? [row.note.id] : [])
                  browse(!picked)
                }}
              >
                {!picked && <ListChecks size={17} />}
                {picked ? 'Cancel' : 'Select'}
              </button>
            </div>
            <div className="passage-buttons">
              <button disabled={!selected.length} onClick={() => stage('flashcards')}>
                <Layers size={15} />
                Flashcards
              </button>
              <button disabled={!selected.length} onClick={() => stage('quiz')}>
                <Lightbulb size={15} />
                Quiz
              </button>
              <button
                className="button primary"
                disabled={!selected.length}
                onClick={() => stage('ask')}
              >
                <Ink /> Ask AI
              </button>
            </div>
            {notice && <p role="status">{notice}</p>}
          </div>
        </section>
      )}
    </Dialog>
  )
}
