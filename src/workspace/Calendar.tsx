import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import {
  ArrowRight,
  CalendarDays,
  Check,
  Copy,
  ChevronLeft,
  ChevronRight,
  Settings2,
  SquarePen,
} from 'lucide-react'
import { wikiPath } from '../core/links'
import type { Note, Vault } from '../core/model'
import { dailyPlan, dayIndex, dayKey, entryText, monthGrid, readDay, shiftDay } from '../core/days'
import { dirname, isTex, title, validatePath } from '../core/paths'
import { foldersFor, templatesOf } from '../core/templates'
import { starters } from '../core/starters'
import { message } from '../core/store'
import { Dialog, IconButton } from '../ui'
import { Artwork } from './Covers'
import { NoteIcon } from './Sidebar'
import type { WorkspaceActions } from './types'
import './calendar.css'

type Props = WorkspaceActions & { compose: (date: Date) => void }
const seasons = [
  'seba',
  'mist',
  'blossoms',
  'kyoto',
  'katakura',
  'lilies',
  'satta',
  'summit',
  'garden',
  'ejiri',
  'isawa',
  'inokashira',
]
const monthName = new Intl.DateTimeFormat('en', { month: 'long' })
const fullDate = new Intl.DateTimeFormat('en', {
  weekday: 'long',
  year: 'numeric',
  month: 'long',
  day: 'numeric',
})
const weekday = new Intl.DateTimeFormat('en', { weekday: 'long' })
const time = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' })
const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

function Defaults({
  vault,
  notes,
  book,
  back,
}: {
  vault: Vault
  notes: Note[]
  book: Props['book']
  back: () => void
}) {
  const initial = dailyPlan(vault, notes, new Date())
  const [folder, choose] = useState(initial.folder)
  const [template, pick] = useState(initial.missing ? '' : (vault.daily?.template ?? ''))
  const [cover, toggle] = useState(initial.cover)
  const [error, warn] = useState('')
  const templates = templatesOf(notes).filter((n) => !isTex(n.path))
  return (
    <Dialog title="Daily notes" close={back} className="daily-options">
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault()
          try {
            const path = folder.trim()
            if (path) validatePath(path, true)
            book.setDaily({ folder: path, template, cover })
            back()
          } catch (e) {
            warn(message(e))
          }
        }}
      >
        <p>Today opens your existing entry. New entries use the date as their filename.</p>
        <label>
          Daily note folder
          <input
            data-focus
            list="daily-folders"
            value={folder}
            onChange={(e) => choose(e.target.value)}
            placeholder="Vault root"
            autoComplete="off"
          />
        </label>
        <datalist id="daily-folders">
          {foldersFor(vault, notes)
            .filter((f) => f && !/^templates(?:\/|$)/i.test(f))
            .map((f) => (
              <option key={f} value={f} />
            ))}
        </datalist>
        <label>
          Daily note template
          <select value={template} onChange={(e) => pick(e.target.value)}>
            <option value="">Blank page</option>
            <optgroup label="Mininote">
              {starters
                .filter((s) => s.slug.startsWith('daily-'))
                .map((s) => (
                  <option key={s.slug} value={s.slug}>
                    {s.label}
                  </option>
                ))}
              {starters
                .filter((s) => !s.slug.startsWith('daily-'))
                .map((s) => (
                  <option key={s.slug} value={s.slug}>
                    {s.label}
                  </option>
                ))}
            </optgroup>
            {templates.length > 0 && (
              <optgroup label="My templates">
                {templates.map((n) => (
                  <option key={n.id} value={n.path}>
                    {title(n.path)}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </label>
        {!!template && (
          <label className="pattern-cover">
            <input type="checkbox" checked={cover} onChange={(e) => toggle(e.target.checked)} />
            Include the template’s cover
          </label>
        )}
        {initial.missing && (
          <p>Your previous template was moved or deleted. Choose a replacement.</p>
        )}
        {error && (
          <p className="danger" role="alert">
            {error}
          </p>
        )}
        <div className="form-end">
          <button type="button" className="button quiet" onClick={back}>
            Cancel
          </button>
          <button className="button primary">
            <Check />
            Save defaults
          </button>
        </div>
      </form>
    </Dialog>
  )
}

function DateLink({ date, note }: { date: string; note?: Note }) {
  const [state, set] = useState<'ready' | 'copied' | 'manual'>('ready')
  const text = note ? '[[/' + wikiPath(note.path) + '|' + date + ']]' : '[[' + date + ']]'
  useEffect(() => {
    if (state !== 'copied') return
    const timeout = setTimeout(() => set('ready'), 1800)
    return () => clearTimeout(timeout)
  }, [state])
  if (state === 'manual')
    return (
      <input
        className="calendar-manual"
        aria-label="Copy this date link"
        readOnly
        value={text}
        autoFocus
        onFocus={(e) => e.target.select()}
      />
    )
  return (
    <button
      className="calendar-link"
      title="Copy date link"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text)
          set('copied')
        } catch {
          set('manual')
        }
      }}
    >
      {state === 'copied' ? <Check size={14} /> : <Copy size={14} />}
      <span>{state === 'copied' ? 'Copied' : note ? 'Copy link' : text}</span>
    </button>
  )
}

function Pages({
  label,
  items,
  open,
  clock = false,
}: {
  label: string
  items: Note[]
  open: Props['open']
  clock?: boolean
}) {
  const [limit, more] = useState(12)
  if (!items.length) return null
  return (
    <section className="calendar-pages">
      <h4>{label}</h4>
      {items.slice(0, limit).map((note) => (
        <button key={note.id} title={note.path} onClick={() => open(note.id)}>
          <NoteIcon n={note} />
          <span>{title(note.path)}</span>
          {clock ? <time>{time.format(note.modified)}</time> : <ArrowRight size={14} />}
        </button>
      ))}
      {items.length > limit && (
        <button className="calendar-rest" onClick={() => more(limit + 24)}>
          Show more
        </button>
      )}
    </section>
  )
}

export default function Calendar({ book, compose, open, show }: Props) {
  const { notes, vault } = book.state()
  const [now, tick] = useState(() => new Date())
  const [selected, select] = useState(now)
  const [editing, configure] = useState(false)
  const [direction, turn] = useState('next')
  const grid = useRef<HTMLDivElement>(null)
  const touch = useRef<{ x: number; y: number }>(null)
  const index = useMemo(() => dayIndex(notes), [notes])
  const key = dayKey(selected)
  const today = dayKey(now)
  const day = index.get(key)
  const first = dailyPlan(vault, notes, selected).match ?? day?.entries[0]
  const entries = day?.entries ?? []
  const mentions = day?.mentions ?? []
  const ids = new Set(mentions.map((n) => n.id))
  const edited = day?.edits.filter((n) => !ids.has(n.id)) ?? []
  const page = selected.getMonth()
  const year = selected.getFullYear()
  const art = seasons[page]
  const cells = monthGrid(selected)
  const otherYears = useMemo(
    () =>
      [...index]
        .filter(([date]) => date.slice(5) === key.slice(5) && date < key)
        .sort(([a], [b]) => b.localeCompare(a))
        .flatMap(([, day]) => day.entries),
    [index, key],
  )
  const snippet = first ? entryText(first.text) : ''
  const monthKey = key.slice(0, 7)
  useEffect(() => {
    const next = new Date()
    next.setHours(24, 0, 0, 0)
    const timer = setTimeout(
      () => tick(new Date()),
      Math.max(500, next.getTime() - Date.now() + 100),
    )
    return () => clearTimeout(timer)
  }, [now])
  function go(date: Date, focus = false) {
    if (date.getFullYear() < 1000 || date.getFullYear() > 9999) return
    if (dayKey(date).slice(0, 7) !== monthKey) turn(date > selected ? 'next' : 'previous')
    select(date)
    if (focus)
      requestAnimationFrame(() =>
        grid.current
          ?.querySelector<HTMLButtonElement>('button[tabindex="0"]')
          ?.focus({ preventScroll: true }),
      )
  }
  function move(e: KeyboardEvent) {
    const by: Record<string, number> = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -7,
      ArrowDown: 7,
      Home: -((selected.getDay() + 6) % 7),
      End: 6 - ((selected.getDay() + 6) % 7),
    }
    if (e.key === 'Enter') {
      if (first) open(first.id)
      else compose(readDay(key)!)
    } else if (Object.hasOwn(by, e.key)) go(shiftDay(selected, by[e.key]), true)
    else if (e.key === 'PageUp' || e.key === 'PageDown')
      go(shiftDay(selected, (e.key === 'PageUp' ? -1 : 1) * (e.shiftKey ? 12 : 1), 'month'), true)
    else return
    e.preventDefault()
  }
  if (editing) return <Defaults {...{ book, vault, notes }} back={() => configure(false)} />
  return (
    <Dialog title="Calendar" close={() => show(null)} className="calendar">
      <div className="calendar-spread">
        <div
          className="calendar-month"
          onTouchStart={(e) => {
            const finger = e.touches[0]
            touch.current = e.touches.length === 1 ? { x: finger.clientX, y: finger.clientY } : null
          }}
          onTouchEnd={(e) => {
            const start = touch.current
            touch.current = null
            if (!start) return
            const finger = e.changedTouches[0],
              x = finger.clientX - start.x,
              y = finger.clientY - start.y
            if (Math.abs(x) > 64 && Math.abs(x) > Math.abs(y) * 1.5)
              go(shiftDay(selected, x > 0 ? -1 : 1, 'month'))
          }}
        >
          <div className={'calendar-art ' + direction}>
            <div key={monthKey}>
              <Artwork id={art} />
            </div>
          </div>
          <div className="calendar-picker">
            <div className="calendar-title">
              <h3 aria-live="polite">
                {monthName.format(selected)} <span>{year}</span>
              </h3>
              <IconButton
                label="Previous month"
                icon={ChevronLeft}
                onClick={() => go(shiftDay(selected, -1, 'month'))}
              />
              <IconButton
                label="Next month"
                icon={ChevronRight}
                onClick={() => go(shiftDay(selected, 1, 'month'))}
              />
            </div>
            <div
              className="calendar-days"
              role="grid"
              aria-label="Choose a day"
              ref={grid}
              onKeyDown={move}
            >
              <div role="row">
                {days.map((d) => (
                  <span key={d} role="columnheader">
                    {d}
                  </span>
                ))}
              </div>
              {Array.from({ length: cells.length / 7 }, (_, i) => (
                <div key={i} role="row">
                  {cells.slice(i * 7, i * 7 + 7).map((date) => {
                    const label = dayKey(date),
                      list = index.get(label),
                      current = label === key
                    const status = list?.entries.length
                      ? 'entry'
                      : list?.mentions.length
                        ? 'linked'
                        : list?.edits.length
                          ? 'edited'
                          : ''
                    return (
                      <span key={label} role="gridcell" aria-selected={current}>
                        <button
                          data-focus={current ? '' : undefined}
                          aria-label={
                            fullDate.format(date) +
                            (status === 'entry'
                              ? ', journal entry'
                              : status === 'edited'
                                ? ', notes edited'
                                : status === 'linked'
                                  ? ', mentioned in a note'
                                  : '')
                          }
                          data-date={label}
                          data-state={status}
                          aria-current={label === today ? 'date' : undefined}
                          className={
                            (current ? 'selected ' : '') +
                            (date.getMonth() !== page ? 'outside' : '')
                          }
                          tabIndex={current ? 0 : -1}
                          onClick={() => go(date, true)}
                        >
                          {date.getDate()}
                          {current && (
                            <svg
                              className="calendar-ring"
                              aria-hidden="true"
                              viewBox="0 0 42 42"
                              fill="none"
                            >
                              <path
                                d="M31.3 5.2C23 1.1 8 4 4.3 17.1C1 28.9 10.1 39.9 22.1 39.4C32.4 39 40.1 30.5 39.1 19.2C38.4 10.1 30.6 3.2 20.5 3.3C14 3.2 6.2 9.2 4.4 18.7"
                                stroke="currentColor"
                                strokeWidth="1.7"
                                strokeLinecap="round"
                                pathLength={1}
                              />
                              <path
                                d="M12.4 6.8Q26 -1 36 11Q46 27 30 37M5.5 12Q-3 27 11 36"
                                stroke="currentColor"
                                strokeWidth=".6"
                                opacity=".8"
                              />
                            </svg>
                          )}
                        </button>
                      </span>
                    )
                  })}
                </div>
              ))}
            </div>
            <div className="calendar-foot">
              <button onClick={() => go(new Date(), true)}>Today</button>
              <label>
                <CalendarDays size={15} /> Go to date
                <input
                  type="date"
                  min="1000-01-01"
                  max="9999-12-31"
                  aria-label="Go to date"
                  value={key}
                  onClick={(e) => {
                    try {
                      e.currentTarget.showPicker?.()
                    } catch {
                      /* native picker */
                    }
                  }}
                  onChange={(e) => {
                    const d = readDay(e.target.value)
                    if (d) go(d)
                  }}
                />
              </label>
            </div>
          </div>
        </div>
        <div className="calendar-details">
          <IconButton
            icon={Settings2}
            className="daily-configure"
            label="Daily note settings"
            onClick={() => configure(true)}
          />
          <div className="calendar-agenda" key={key}>
            <div className="calendar-when">
              {key === today ? 'Today · ' : ''}
              {weekday.format(selected)}
            </div>
            <h3>
              {monthName.format(selected)} {selected.getDate()}
            </h3>
            {first ? (
              <button className="calendar-entry" onClick={() => open(first.id)} title={first.path}>
                {snippet && <span className="calendar-excerpt">{snippet}</span>}
                <span className="calendar-read">
                  {first.cover && (
                    <span className="calendar-stamp">
                      <Artwork id={first.cover} thumb y={first.coverY} />
                    </span>
                  )}
                  <span>
                    <strong>{title(first.path) === key ? 'Open entry' : title(first.path)}</strong>
                    <small>{dirname(first.path) || vault.name}</small>
                  </span>
                  <ArrowRight size={16} />
                </span>
              </button>
            ) : (
              <button
                className="button primary calendar-write"
                onClick={() => compose(readDay(key)!)}
              >
                <SquarePen />
                Write an entry
              </button>
            )}
            {first && <DateLink date={key} note={first} />}
            <Pages
              label="Other entries"
              items={entries.filter((n) => n.id !== first?.id)}
              open={open}
            />
            <Pages label="Also on this date" items={otherYears} open={open} />
            <Pages label="Mentions this day" items={mentions} open={open} />
            <Pages label="Last edited this day" items={edited} open={open} clock />
            {!edited.length && !entries.length && !mentions.length && !otherYears.length && (
              <div className="calendar-empty">
                Link this date in any note to find it here.
                <DateLink date={key} />
              </div>
            )}
          </div>
        </div>
      </div>
    </Dialog>
  )
}
