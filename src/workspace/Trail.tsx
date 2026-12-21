import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Link2,
  X,
} from 'lucide-react'
import { Ink } from '../ai/Ink'
import type { Note } from '../core/model'
import { isTex, title } from '../core/paths'
import { linkAppendix, mention, type NoteGraph } from '../core/trails'
import { IconButton } from '../ui'
import { Artwork } from './Covers'
import { Bookplate } from './Bookplate'
import './trail.css'

type Props = {
  graph: NoteGraph
  route: Note[]
  start: Note
  end: Note
  size: { width: number; height: number }
  origins?: Map<string, DOMRect>
  open: (id: string) => void
  reset: () => void
  write?: (notes: Note[]) => void
  link?: (source: Note, text: string) => void
}

function routeWindow(count: number, step: number, max: number) {
  const offset = Math.min(Math.max(0, step - Math.floor((max - 2) / 2)), Math.max(0, count - max))
  return { offset, length: Math.min(count, max) }
}

export function Trail({
  graph,
  start,
  end,
  route,
  size,
  origins,
  open,
  reset,
  write,
  link,
}: Props) {
  const [{ width, height }, resize] = useState(size)
  const [cursor, go] = useState(0)
  const [approved, approve] = useState<{ source: Note; target: Note }>()
  const entered = useRef(false)
  const [error, warn] = useState('')
  const frame = useRef<HTMLDivElement>(null)
  const touch = useRef<{ x: number; y: number } | undefined>(undefined)
  const steps = route.length - 1
  const connected = steps > 0
  const step = Math.max(0, Math.min(cursor, steps - 1))
  const points = connected ? route : [start, end]
  const max = Math.min(6, Math.max(3, Math.floor(width / 175)))
  const { offset, length } = routeWindow(points.length, step, max)
  const row = points.slice(offset, offset + length)
  const evidence = useMemo(
    () => (connected ? mention(graph, points[step], points[step + 1]) : undefined),
    [graph, step, connected, route],
  )
  const source = isTex(start.path) ? end : start
  const target = source === end ? start : end
  const confirm = approved?.source === source && approved.target === target
  const appendix = useMemo(
    () => (!connected && link ? linkAppendix(source, target, graph.live) : undefined),
    [connected, link, source, target, graph],
  )
  const middle = Math.max(1, Math.min(step - 1, points.length - 4))
  const summary =
    points.length <= 5
      ? points
      : [points[0], ...points.slice(middle, middle + 3), points[points.length - 1]]
  useLayoutEffect(() => {
    const el = frame.current!
    const measure = () =>
      resize((prev) =>
        prev.width === el.clientWidth && prev.height === el.clientHeight
          ? prev
          : { width: el.clientWidth, height: el.clientHeight },
      )
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(el)
    return () => watch.disconnect()
  }, [])
  useLayoutEffect(() => {
    const el = frame.current!
    if (entered.current || !origins?.size || el.clientWidth !== width || el.clientHeight !== height)
      return
    entered.current = true
    const animate = Array.from(el.querySelectorAll<HTMLElement>('.trail-stop')).map((stop) => ({
      stop,
      old: origins.get(stop.dataset.key!),
      current: stop.getBoundingClientRect(),
    }))
    for (const [i, { stop, old, current }] of animate.entries()) {
      if (!old) continue
      const x = old.left + old.width / 2 - current.left - current.width / 2
      const y = old.top + old.height / 2 - current.top - current.height / 2
      stop.animate(
        [
          { translate: x + 'px ' + y + 'px', scale: '' + old.width / current.width },
          { translate: '0px 0px', scale: '1' },
        ],
        { duration: 725, delay: 35 * i, easing: 'cubic-bezier(.2,.8,.24,1)', fill: 'backwards' },
      )
    }
  }, [width, height, origins])
  useEffect(() => {
    frame.current?.focus({ preventScroll: true })
  }, [])
  const small = width < 600
  const range = Math.min(
    width - (small ? (length === 2 ? width * 0.43 : width * 0.34) : Math.min(246, width * 0.31)),
    (length - 1) * (small ? 220 : 350),
  )
  const diameter = Math.min(
    small ? 74 : 125,
    Math.max(48, (range / (length - 1)) * 0.52),
    Math.max(45, height * 0.2),
  )
  const rise = Math.min(small ? 28 : 54, Math.max(0, (height - (small ? 460 : 555)) * 0.23))
  const coords = row.map((_, i) => ({
    x: width / 2 + range * (i / (length - 1) - 0.5),
    y: diameter / 2 + rise * (1 + Math.cos(Math.PI * (offset + i))),
  }))
  function next(by: number) {
    go(Math.max(0, Math.min(steps - 1, step + by)))
  }
  const linkNotes = () => {
    if (!link || !appendix) return
    try {
      link(source, appendix.text)
      approve(undefined)
      warn('')
    } catch (e) {
      warn(e instanceof Error ? e.message : 'Could not add this link.')
    }
  }
  return (
    <div
      ref={frame}
      tabIndex={-1}
      onTouchStart={(e) => {
        const first = e.touches[0]
        touch.current = e.touches.length === 1 ? { x: first.clientX, y: first.clientY } : undefined
      }}
      onTouchCancel={() => {
        touch.current = undefined
      }}
      onTouchEnd={(e) => {
        const initial = touch.current
        touch.current = undefined
        if (!initial || e.touches.length || steps < 2 || !e.changedTouches.length) return
        const now = e.changedTouches[0]
        const dx = now.clientX - initial.x,
          dy = now.clientY - initial.y
        if (Math.abs(dx) > Math.max(46, Math.abs(dy) * 1.7)) {
          if (e.cancelable) e.preventDefault()
          next(dx < 0 ? 1 : -1)
        }
      }}
      className={'trail' + (connected ? '' : ' separated')}
      aria-label="Path between notes"
      role="region"
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          e.preventDefault()
          next(e.key === 'ArrowRight' ? 1 : -1)
        }
        if (e.key === 'Escape' && confirm) {
          e.preventDefault()
          e.stopPropagation()
          approve(undefined)
        }
      }}
    >
      <div className="trail-inner">
        <div className="trail-lead">
          <button onClick={reset}>
            <ArrowLeft size={15} /> Pick another note
          </button>
          <span>
            {connected ? (steps === 1 ? 'Directly linked' : steps + ' links apart') : 'No path yet'}
          </span>
        </div>
        <div className="trail-art" style={{ height: diameter + rise * 2 + (small ? 49 : 66) }}>
          <svg
            className="trail-thread"
            width={width}
            height={diameter + rise * 2 + 10}
            aria-hidden="true"
          >
            {coords.slice(1).map(({ x, y }, i) => {
              const left = coords[i],
                span = x - left.x
              const d =
                'M' +
                left.x +
                ' ' +
                left.y +
                ' C' +
                (left.x + span * 0.43) +
                ' ' +
                left.y +
                ' ' +
                (x - span * 0.43) +
                ' ' +
                y +
                ' ' +
                x +
                ' ' +
                y
              return (
                <g
                  key={row[i].id + '-' + row[i + 1].id}
                  className={i + offset === step ? 'active' : ''}
                >
                  <path
                    d={d}
                    pathLength={100}
                    style={{ '--wait': 130 + i * 160 + 'ms' } as CSSProperties}
                  />
                  {connected && <circle r="3" cx={(x + left.x) / 2} cy={(y + left.y) / 2} />}
                </g>
              )
            })}
          </svg>
          {row.map((note, i) => {
            const { x, y } = coords[i]
            const highlighted = i + offset === step || i + offset === step + 1
            return (
              <button
                key={note.id}
                data-key={note.id}
                title={note.path}
                className={'trail-stop' + (highlighted ? ' here' : '')}
                aria-label={'Open ' + title(note.path)}
                onClick={() => open(note.id)}
                style={
                  {
                    left: x,
                    top: y,
                    '--size': diameter + 'px',
                    '--span': (range / (length - 1)) * 0.99 + 'px',
                    '--wait': i * 145 + 'ms',
                  } as CSSProperties
                }
              >
                <span className={'trail-picture' + (origins?.has(note.id) ? ' gliding' : '')}>
                  {note.cover ? (
                    <Artwork id={note.cover} thumb y={note.coverY} />
                  ) : (
                    <Bookplate name={title(note.path)} />
                  )}
                </span>
                <span className="trail-name">{title(note.path)}</span>
              </button>
            )
          })}
          {offset > 0 && (
            <button
              className="trail-overflow previous"
              onClick={() => next(-1)}
              aria-label="Show earlier notes"
            >
              +{offset}
            </button>
          )}
          {offset + length < points.length && (
            <button
              className="trail-overflow later"
              onClick={() => next(1)}
              aria-label="Show later notes"
            >
              +{points.length - offset - length}
            </button>
          )}
        </div>
        {connected && evidence ? (
          <div className="trail-caption" aria-live="polite">
            <div className="trail-paging">
              {steps > 1 && (
                <IconButton
                  label="Previous link"
                  size={16}
                  icon={ChevronLeft}
                  onClick={() => next(-1)}
                  disabled={!step}
                />
              )}
              <button onClick={() => open(evidence.from.id)} title={evidence.from.path}>
                <span>
                  {steps > 1 ? step + 1 + ' / ' + steps + '　' : ''}In {title(evidence.from.path)}
                </span>
                <ArrowUpRight size={14} />
              </button>
              {steps > 1 && (
                <IconButton
                  label="Next link"
                  size={16}
                  icon={ChevronRight}
                  onClick={() => next(1)}
                  disabled={step + 1 >= steps}
                />
              )}
            </div>
            <blockquote key={evidence.from.id + evidence.to.id}>
              “{evidence.before}
              <button onClick={() => open(evidence.to.id)}>{evidence.word}</button>
              {evidence.after}”
            </blockquote>
          </div>
        ) : (
          <div className="trail-caption">
            <h3>These pages don’t meet yet.</h3>
            {appendix ? (
              <p>Link them here or write a new page about how they fit together.</p>
            ) : (
              <p>Write a new page about how they fit together.</p>
            )}
          </div>
        )}
        <div className="trail-choices">
          {appendix &&
            (confirm ? (
              <div className="trail-confirm">
                <p>
                  Append <code>{appendix.line}</code> to <strong>{title(source.path)}</strong>?
                </p>
                <button onClick={linkNotes}>
                  <Check size={16} /> Add link
                </button>
                <IconButton label="Cancel link" icon={X} onClick={() => approve(undefined)} />
              </div>
            ) : (
              <button onClick={() => approve({ source, target })}>
                <Link2 size={16} /> Link these notes
              </button>
            ))}
          {write && (!appendix || !confirm) && (
            <button className="trail-ai" onClick={() => write(summary)}>
              <Ink />
              {points.length > 5 ? 'Write from 5 notes' : 'Connect with AI'}
              <ArrowRight size={14} />
            </button>
          )}
        </div>
        {error && <p role="alert">{error}</p>}
      </div>
    </div>
  )
}
