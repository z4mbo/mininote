import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { ArrowUpRight, ChevronRight, Plus } from 'lucide-react'
import type { Note } from '../core/model'
import { dirname, title } from '../core/paths'
import { Artwork } from '../workspace/Covers'
import { Bookplate } from '../workspace/Bookplate'
import { visibleText } from './evidence'
import type { connectionIndex, linkPlan, Term } from './tasks'
import './connections.css'

type Match = ReturnType<ReturnType<typeof connectionIndex>['lookup']>
type Plan = ReturnType<typeof linkPlan>
interface Node {
  name: string
  active: boolean
  note?: Note
}

function excerpt(note: Note) {
  return visibleText({ ...note, text: note.text.slice(0, 3500) })
    .replace(/\n+From [^\n]*$/, '')
    .replace(/\s+/g, ' ')
    .slice(0, 164)
    .trim()
}

function Print({ note }: { note: Note }) {
  return note.cover ? <Artwork id={note.cover} thumb /> : <Bookplate name={title(note.path)} />
}

// Each point represents a real proposal in the list. Keep the points in
// place during selection so the user can see precisely what will change.
export function Branches({ source, items, focus }: { source: Note; items: Node[]; focus: number }) {
  const count = items.length
  return (
    <div className="connection-print" aria-hidden="true">
      <svg viewBox="0 0 320 116" preserveAspectRatio="xMidYMid meet">
        {items.map(({ active, note }, i) => {
          const side = i % 2 ? 1 : -1
          const n = Math.floor((count + (side < 0 ? 1 : 0)) / 2)
          const rank = Math.floor(i / 2)
          const t = n === 1 ? 0.5 : rank / (n - 1)
          const y = 20 + 74 * t + side * 7 * Math.cos(t * 2.9)
          const x = 160 + side * (70 + 45 * Math.sin(t * 2.86) + (17 * ((i * 7) % 4)) / 3)
          const dx = side * 43
          const dotted = !note
          return (
            <g
              key={i}
              style={{ '--branch': i } as CSSProperties}
              className={
                (active ? 'chosen ' : '') + (focus === i ? 'focus ' : '') + (dotted ? 'fresh' : '')
              }
            >
              <path
                d={
                  'M160 57 C' +
                  (160 + dx) +
                  ' ' +
                  (60 + side * 12) +
                  ' ' +
                  (x - dx * 0.67) +
                  ' ' +
                  (y + side * 5) +
                  ' ' +
                  x +
                  ' ' +
                  y
                }
                pathLength="1"
              />
              <circle cx={x} cy={y} r={note ? 8 : 4.3} />
              <circle cx={x} cy={y} r={note ? 12 : 9.5} className="orbit" />
            </g>
          )
        })}
      </svg>
      <div>
        <Print note={source} />
      </div>
    </div>
  )
}

export function Terms({
  terms,
  selected,
  matches,
  change,
  select,
  focus,
  focused,
}: {
  terms: Term[]
  selected: boolean[]
  matches: Match[]
  change: (terms: Term[]) => void
  select: (selection: boolean[]) => void
  focus: (value: number) => void
  focused: number
}) {
  const [adding, setAdding] = useState(false)
  const [newTerm, enter] = useState('')
  function edit(i: number, patch: Partial<Term>) {
    change(terms.map((t, k) => (k === i ? { ...t, ...patch } : t)))
  }
  function toggle(i: number, on: boolean) {
    select(selected.map((v, k) => (k === i ? on : v)))
  }
  function add() {
    const name = newTerm.trim()
    if (!name) return
    change([...terms, { title: name, body: '## Notes\n' }])
    select([...selected, true])
    focus(terms.length)
    setAdding(false)
    enter('')
    requestAnimationFrame(() => {
      const row = document.querySelector<HTMLElement>(
        '.ai-review [data-term="' + terms.length + '"]',
      )
      const details = row?.querySelector('details')
      if (details) details.open = true
      row?.querySelector<HTMLInputElement>('input[type="text"]')?.focus()
    })
  }
  return (
    <>
      <div className="term-list">
        {terms.map((term, i) => {
          const { target, matches: files, ambiguous, already, self, missing } = matches[i]
          const unavailable = already || self
          const label = self
            ? 'This note'
            : already
              ? 'Already linked'
              : missing
                ? 'File changed'
                : ambiguous
                  ? 'Choose file'
                  : target
                    ? 'Link existing'
                    : 'New note'
          return (
            <div
              key={i}
              data-term={i}
              onMouseEnter={() => focus(i)}
              onFocus={() => focus(i)}
              className={
                'term ' +
                (selected[i] && !unavailable ? 'checked ' : '') +
                (i === focused ? 'traced' : '')
              }
            >
              <label>
                <input
                  aria-label={'Link ' + (term.title || 'untitled note')}
                  type="checkbox"
                  checked={selected[i] && !unavailable}
                  disabled={unavailable}
                  onChange={(e) => toggle(i, e.target.checked)}
                />
              </label>
              <details>
                <summary>
                  <span>
                    {term.title || 'Untitled'}
                    <small>{label}</small>
                  </span>
                  <ChevronRight size={15} />
                </summary>
                <input
                  className="field"
                  type="text"
                  aria-label="Connection title"
                  maxLength={132}
                  value={term.title}
                  onChange={(e) =>
                    edit(i, {
                      title: e.target.value,
                      anchor: term.anchor ?? term.title,
                      targetId: undefined,
                    })
                  }
                />
                {term.anchor && term.anchor !== term.title && (
                  <p className="term-hint">Keep “{term.anchor}” in the text.</p>
                )}
                {target ? (
                  <div className="existing-term">
                    <strong>{target.path}</strong>
                    <p>
                      {visibleText({ ...target, text: target.text.slice(0, 3500) })
                        .replace(/\s+/g, ' ')
                        .slice(0, 164) || 'Blank page'}
                    </p>
                    <small>The file stays unchanged.</small>
                  </div>
                ) : ambiguous || missing ? (
                  <p className="term-hint">Choose a file below or use a different title.</p>
                ) : (
                  <textarea
                    rows={3}
                    aria-label="Linked draft"
                    className="field"
                    value={term.body}
                    onChange={(e) => edit(i, { body: e.target.value })}
                  />
                )}
              </details>
              {(files.length > 1 || missing) && (
                <select
                  aria-label={'Choose note for ' + term.title}
                  className="field term-choice"
                  value={missing ? '' : (term.targetId ?? '')}
                  onChange={(e) => {
                    edit(i, { targetId: e.target.value || undefined })
                    toggle(i, true)
                  }}
                >
                  <option value="" disabled>
                    Choose an existing file…
                  </option>
                  {files.map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.path}
                    </option>
                  ))}
                </select>
              )}
            </div>
          )
        })}
      </div>
      {adding ? (
        <form
          className="add-term"
          onSubmit={(e) => {
            e.preventDefault()
            add()
          }}
        >
          <input
            className="field"
            autoFocus
            aria-label="Another keyword"
            value={newTerm}
            onChange={(e) => enter(e.target.value)}
            placeholder="Word or phrase…"
            maxLength={120}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault()
                e.stopPropagation()
                setAdding(false)
              }
            }}
          />
          <button type="submit" className="button quiet" disabled={!newTerm.trim()}>
            Add
          </button>
          <button type="button" className="button quiet" onClick={() => setAdding(false)}>
            Cancel
          </button>
        </form>
      ) : (
        terms.length < 16 && (
          <button className="add-term-button" onClick={() => setAdding(true)}>
            <Plus size={14} />
            Add a keyword
          </button>
        )
      )}
    </>
  )
}

export function Connected({
  plan,
  source,
  open,
  graph,
  close,
  notes,
}: {
  source: Note
  plan: Plan
  open: (id: string) => void
  graph: () => void
  close: () => void
  notes: Note[]
}) {
  const [over, set] = useState(-1)
  const root = useRef<HTMLElement>(null)
  useEffect(() => {
    root.current?.closest('.ai-scroll')?.scrollTo(0, 0)
    root.current?.querySelector('h3')?.focus({ preventScroll: true })
  }, [])
  const newFolder = plan.added.length ? dirname(plan.added[0].path) || 'the vault root' : ''
  const live = new Map(notes.filter((n) => !n.trashed).map((n) => [n.id, n]))
  const items = plan.links.map((n) => ({ name: title(n.path), active: true, note: live.get(n.id) }))
  return (
    <section className="ai-connected" ref={root}>
      <Branches source={source} items={items} focus={over} />
      <h3 tabIndex={-1}>
        {items.length} {items.length === 1 ? 'connection' : 'connections'} saved
      </h3>
      <p>
        {plan.added.length
          ? plan.added.length +
            (plan.added.length === 1 ? ' new page in ' : ' new pages in ') +
            newFolder +
            '.'
          : 'Linked to existing pages.'}{' '}
        The original words stay in your note.
      </p>
      <div className="connected-list" onMouseLeave={() => set(-1)}>
        {items.map(({ note: n }, i) =>
          n ? (
            <button
              key={n.id}
              onFocus={() => set(i)}
              onBlur={() => set(-1)}
              onMouseEnter={() => set(i)}
              style={{ '--order': i } as CSSProperties}
              title={n.path}
              onClick={() => open(n.id)}
            >
              <span
                className="linked-print"
                aria-hidden="true"
                style={
                  {
                    '--print-tone': ['#a45234', '#41617a', '#557054', '#745878'][i % 4],
                  } as CSSProperties
                }
              >
                <Print note={n} />
              </span>
              <span>
                {title(n.path)}
                <small>{excerpt(n) || n.path}</small>
              </span>
              <ArrowUpRight size={15} />
            </button>
          ) : null,
        )}
      </div>
      <button
        className="button primary"
        onClick={() => {
          close()
          graph()
        }}
      >
        Explore graph <ChevronRight />
      </button>
      <button className="button quiet" onClick={close}>
        Back to writing
      </button>
    </section>
  )
}
