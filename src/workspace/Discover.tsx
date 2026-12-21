import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Link2,
  RotateCcw,
  ScanText,
} from 'lucide-react'
import { Ink } from '../ai/Ink'
import { visibleText } from '../ai/evidence'
import CompareWorker from '../core/discover.worker?worker&inline'
import { eligible, type Relation, type Span } from '../core/discover'
import { relatedLink } from '../core/relatedLink'
import { proseMask } from '../core/markdown'
import { fragment } from '../core/trails'
import { dirname, title } from '../core/paths'
import type { Note } from '../core/model'
import { message } from '../core/store'
import { Dialog, IconButton } from '../ui'
import { Artwork } from './Covers'
import { Bookplate } from './Bookplate'
import type { WorkspaceActions } from './types'
import './discover.css'

type Props = WorkspaceActions & { note: Note; ask: (id?: string) => void }
type PageProps = { page: Note; hit?: Span; open: WorkspaceActions['open'] }

function Passage({ page, hit, open }: PageProps) {
  const name = title(page.path)
  const { before, word, after } = useMemo(() => {
    const text = proseMask(page.text).replace(/\0/g, ' ')
    if (hit) return { ...fragment(text, hit.from, hit.to), word: page.text.slice(hit.from, hit.to) }
    const line =
      visibleText({ ...page, text })
        .split('\n')
        .find((row) => row.trim()) ?? ''
    const before = line.length > 147 ? line.slice(0, 141).replace(/\s+\S*$/, '') + '…' : line
    return { before, word: '', after: '' }
  }, [page, hit])
  return (
    <article className="related-leaf">
      <button
        className="related-target"
        type="button"
        onClick={() => open(page.id, word ? [word] : [])}
        title={page.path}
      >
        <span className="related-art">
          {page.cover ? <Artwork id={page.cover} y={page.coverY} /> : <Bookplate name={name} />}
        </span>
        <span className="related-title">
          <small>{dirname(page.path) || 'Vault root'}</small>{' '}
          <span>
            {name}
            <ArrowUpRight size={14} />
          </span>
        </span>
      </button>
      <p>
        {before}
        {word && <mark>{word}</mark>}
        {after}
      </p>
    </article>
  )
}

function Thread({ joined = false }: { joined?: boolean }) {
  const ref = useRef<SVGSVGElement>(null)
  useLayoutEffect(() => {
    const svg = ref.current!,
      spread = svg.parentElement!
    const [first, second] = spread.querySelectorAll<HTMLElement>('.related-leaf')
    const position = () => {
      const offset = second.offsetTop - first.offsetTop
      svg.style.setProperty('--binding', Math.max(0, offset) + 'px')
    }
    const size = new ResizeObserver(position)
    for (const item of [first, second, spread]) size.observe(item)
    position()
    return () => size.disconnect()
  }, [])
  return (
    <svg
      ref={ref}
      className="related-thread"
      viewBox="0 0 300 92"
      fill="none"
      stroke="currentColor"
      aria-hidden="true"
      preserveAspectRatio="none"
    >
      <path
        d={
          joined
            ? 'M0 46 C87 46 118 46 157 46 C202 46 124 46 171 46 C185 46 216 46 300 46'
            : 'M0 46 C87 43 118 19 157 39 C202 63 121 91 137 50 C148 21 216 50 300 46'
        }
        pathLength="1"
        strokeWidth="1.25"
        vectorEffect="non-scaling-stroke"
      />
      <circle cx="3" cy="46" r="2.5" fill="currentColor" />
      <circle cx="297" cy="46" r="2.5" fill="currentColor" />
    </svg>
  )
}

type Result = { active: string; pages: Note[]; matches: Relation[] }
type Commit = { original: Note; updated: Note }
function unchanged(snapshot: Note | undefined, notes: Note[]) {
  if (!snapshot) return false
  const current = notes.find((n) => n.id === snapshot.id)
  return (
    current && !current.trashed && current.path === snapshot.path && current.text === snapshot.text
  )
}

export default function Discover({ book, note, show, open, ask }: Props) {
  const [results, finish] = useState<Result>()
  const [revision, refresh] = useState(0)
  const [error, warn] = useState('')
  const [at, select] = useState(0)
  const [confirm, review] = useState(false)
  const [inline, insert] = useState(false)
  const [done, saved] = useState<Commit>()
  const gesture = useRef<{ x: number; y: number }>(undefined)
  const close = () => show(null)
  const notes = book.state().notes
  useEffect(() => {
    const source = book.state().notes
    let worker: Worker
    function fail() {
      warn('Couldn’t compare these notes on this device. Try again or scan the current note.')
    }
    try {
      worker = new CompareWorker()
      worker.onerror = fail
      worker.onmessage = ({ data }: { data: { error?: string; results: Relation[] } }) => {
        worker.terminate()
        if (data.error) warn(data.error)
        else finish({ active: note.id, pages: source, matches: data.results })
      }
      // Send only the file identity and content to an on-device worker.
      // Keep vault configuration, disk snapshots and review state out.
      worker.postMessage({
        active: note.id,
        pages: source
          .filter((n) => !n.trashed)
          .map(({ id, path, text, modified }) => ({ id, path, text, modified })),
      })
    } catch {
      fail()
    }
    return () => worker?.terminate()
  }, [book, note.id, revision])

  const match = results?.matches[at]
  const first = results?.pages.find((n) => n.id === results.active)
  const other = results?.pages.find((n) => n.id === match?.id)
  const length = results?.matches.length ?? 0
  const incoming = match?.kind === 'incoming'
  const source = incoming ? other : first
  const target = incoming ? first : other
  const stale = !done && !!match && (!unchanged(first, notes) || !unchanged(other, notes))
  const span = inline ? (incoming ? match?.right : match?.left) : undefined
  const proposed = useMemo(
    () =>
      confirm && source && target && !stale ? relatedLink(source, target, notes, span) : undefined,
    [confirm, source, target, notes, span, stale],
  )
  function again() {
    review(false)
    saved(undefined)
    finish(undefined)
    warn('')
    select(0)
    refresh((n) => n + 1)
  }
  function change(delta: number) {
    if (length < 2 || confirm || done) return
    select((i) => (i + delta + length) % length)
    warn('')
  }
  // WebKit can deliver the first arrow as soon as the worker results paint.
  useLayoutEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return
      if (e.key === 'Escape' && confirm) {
        e.preventDefault()
        review(false)
        return
      }
      if (length < 2 || confirm || done || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return
      e.preventDefault()
      change(e.key === 'ArrowRight' ? 1 : -1)
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [length, confirm, done])

  function apply() {
    if (!proposed || !source || !target) return
    try {
      const latest = relatedLink(source, target, book.state().notes, span)
      if (!latest || latest.text !== proposed.text)
        throw Error('The pages changed. Find connections again to review the latest text.')
      book.applyDraft(source, latest.text)
      saved({ original: source, updated: { ...source, text: latest.text } })
      review(false)
      warn('')
    } catch (e) {
      warn(message(e))
    }
  }
  function undo() {
    if (!done) return
    try {
      book.applyDraft(done.updated, done.original.text)
      saved(undefined)
      warn('')
    } catch (e) {
      warn(message(e))
    }
  }
  const keywords = (
    <button className="related-keywords" type="button" onClick={() => ask()}>
      <ScanText size={16} /> Find keywords
    </button>
  )
  return (
    <Dialog title="Find connections" className="discovery" close={close}>
      {error && (
        <p className="related-error" role="alert">
          {error}
        </p>
      )}
      {match && first && other && source && target ? (
        <>
          <div className="related-meta">
            <span aria-live="polite">
              {match.kind === 'related' ? 'Shared words' : 'Unlinked mention'} · On this device
            </span>
            {length > 1 && !confirm && !done && (
              <div className="related-pager">
                <IconButton
                  icon={ChevronLeft}
                  label="Previous connection"
                  onClick={() => change(-1)}
                  size={16}
                />
                <span aria-live="polite">
                  {at + 1} / {length}
                </span>
                <IconButton
                  icon={ChevronRight}
                  label="Next connection"
                  onClick={() => change(1)}
                  size={16}
                />
              </div>
            )}
          </div>
          <div
            className="related-spread"
            key={other.id}
            onTouchStart={(e) => {
              const p = e.touches[0]
              gesture.current = e.touches.length === 1 ? { x: p.clientX, y: p.clientY } : undefined
            }}
            onTouchEnd={(e) => {
              const start = gesture.current,
                p = e.changedTouches[0]
              gesture.current = undefined
              if (!start || !p) return
              const dx = p.clientX - start.x
              if (Math.abs(dx) > 60 && Math.abs(dx) > 1.6 * Math.abs(p.clientY - start.y))
                change(dx < 0 ? 1 : -1)
            }}
          >
            <Thread joined={!!done} />
            <Passage page={first} hit={match.left} open={open} />
            <Passage page={other} hit={match.right} open={open} />
          </div>
          {stale ? (
            <div className="related-actions">
              <p role="status">A note has changed.</p>
              <button className="button primary" onClick={again}>
                Refresh matches
              </button>
            </div>
          ) : done ? (
            <div className="related-actions">
              <span className="related-saved" role="status">
                <Check size={16} />
                Notes linked
              </span>
              <button
                className="button quiet"
                onClick={undo}
                disabled={!unchanged(done.updated, notes)}
              >
                <RotateCcw size={14} /> Undo
              </button>
              {length > 1 && (
                <button className="button quiet" onClick={again}>
                  Find another
                </button>
              )}
              <button className="button primary" onClick={close}>
                Done
              </button>
            </div>
          ) : confirm ? (
            <section className="related-confirm">
              <div className="related-proposal">
                <span>
                  Update <strong>{source.path}</strong>
                </span>
                <select
                  aria-label="Link placement"
                  value={inline ? 'inline' : 'end'}
                  onChange={(e) => insert(e.target.value === 'inline')}
                >
                  <option value="inline">Link the words</option>
                  <option value="end">Add at the end</option>
                </select>
              </div>
              <code aria-label="Markdown to insert">
                {proposed?.line ?? 'A safe link cannot be made here. Try another placement.'}
              </code>
              <div className="related-actions">
                <button
                  className="button quiet"
                  onClick={() => {
                    review(false)
                    warn('')
                  }}
                >
                  <ArrowLeft size={14} />
                  Back
                </button>
                <button className="button primary" onClick={apply} disabled={!proposed}>
                  <Check size={15} /> Apply link
                </button>
              </div>
            </section>
          ) : (
            <div className="related-actions">
              {keywords}
              <button className="button quiet related-ask" onClick={() => ask(other.id)}>
                <Ink /> Ask about both
              </button>
              <button
                className="button primary"
                onClick={() => {
                  insert(match.kind !== 'related')
                  review(true)
                }}
              >
                <Link2 size={16} /> Link notes
              </button>
            </div>
          )}
        </>
      ) : (
        <div className="related-empty">
          <Ink busy={!results && !error} />
          <h3>
            {!results
              ? error
                ? 'Comparison stopped'
                : 'Reading your notes…'
              : 'No new matches yet'}
          </h3>
          <p>
            {results
              ? eligible(note)
                ? 'No unlinked titles or distinctive phrases in common. Try finding keywords in this note.'
                : 'Choose an ordinary Markdown note to look for related pages.'
              : 'Mininote compares titles and shared phrases on this device.'}
          </p>
          {error && (
            <button className="button quiet" onClick={again}>
              Try again
            </button>
          )}
          {results && eligible(note) && keywords}
          {results && !eligible(note) && (
            <button className="button quiet" onClick={close}>
              Back <ArrowRight size={15} />
            </button>
          )}
        </div>
      )}
    </Dialog>
  )
}
