import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import {
  ArrowLeft,
  ArrowUpRight,
  Focus,
  Hash,
  Minus,
  Plus,
  Search,
  Waypoints,
  X,
} from 'lucide-react'
import type { Note } from '../core/model'
import { graphData } from '../core/links'
import { title } from '../core/paths'
import { IconButton } from '../ui'
import { Ink } from '../ai/Ink'
import { Artwork } from './Covers'
import { layout, limit, line, type Dot } from './layout'
import './graph.css'

type GraphProps = {
  notes: Note[]
  current?: Note
  open: (id: string) => void
  close: () => void
  suggest?: () => void
}
type Point = { x: number; y: number }
type Camera = Point & { zoom: number }
const start: Camera = { x: 0, y: 0, zoom: 1 }
function excerpt(note: Note) {
  return note.text
    .replace(/^---\r?\n[\s\S]*?\n---\s*/, '')
    .replace(/^\s*(#+|- \[[ x]\]|>|-)\s*/gm, '')
    .replace(/[*_[\]~]+/g, '')
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, 170)
}
function magnify(view: Camera, amount: number, anchor = { x: 0, y: 0 }) {
  const zoom = Math.max(0.4, Math.min(5, amount))
  const ratio = zoom / view.zoom
  return {
    x: anchor.x + (view.x - anchor.x) * ratio,
    y: anchor.y + (view.y - anchor.y) * ratio,
    zoom,
  }
}
function separation(points: Map<number, Point>) {
  const [a, b] = Array.from(points.values())
  return Math.max(1, Math.hypot(a.x - b.x, a.y - b.y))
}
function offset(el: HTMLElement, x: number, y: number) {
  const box = el.getBoundingClientRect()
  return { x: x - box.left - box.width / 2, y: y - box.top - box.height / 2 }
}
export function Graph({ notes, current, open, close, suggest }: GraphProps) {
  const [showTags, setShowTags] = useState(false)
  const [local, setLocal] = useState(false)
  const [query, setQuery] = useState('')
  const [hover, setHover] = useState<string>()
  const [camera, set] = useState(start)
  const [size, setSize] = useState({ width: 0, height: 0 })
  const [, paint] = useState(0)
  const area = useRef<HTMLDivElement>(null)
  const find = useRef<HTMLInputElement>(null)
  const pointers = useRef(new Map<number, Point>())
  const gesture = useRef<{
    pointer: number
    start: Point
    origin: Point
    node?: Dot
    moved: boolean
  } | null>(null)
  const pinch = useRef<{ distance: number; before: Camera; at: Point } | undefined>(undefined)
  const raw = useMemo(() => graphData(notes), [notes])
  const text = query.trim().toLowerCase()
  const search = raw.live.length > limit ? text : ''
  const focus = local ? current?.id : undefined
  const graph = useMemo(
    () => layout(raw, { ...size, tags: showTags, current: current?.id, focus, search }),
    [raw, size, showTags, current?.id, focus, search],
  )
  const { nodes, edges } = graph
  const { zoom } = camera
  const matches = nodes.filter((n) => n.name.toLowerCase().includes(text))
  const selected = hover || (text ? matches[0]?.id : undefined)
  const preview = nodes.find((n) => n.id === selected)
  const adjacent = new Set<string>()
  if (selected)
    for (const e of edges) {
      if (e.source.id === selected) adjacent.add(e.target.id)
      if (e.target.id === selected) adjacent.add(e.source.id)
    }
  const centerX = size.width / 2 + camera.x,
    centerY = size.height / 2 + camera.y
  function reset() {
    set(start)
    setHover(undefined)
  }
  useEffect(() => {
    const el = area.current!
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      if (width > 0 && height > 0) {
        setSize({ width, height })
        set(start)
      }
    })
    ro.observe(el)
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      const origin = offset(el, e.clientX, e.clientY)
      set((c) => magnify(c, c.zoom * Math.exp(-e.deltaY * 0.0019), origin))
    }
    const key = (e: KeyboardEvent) => {
      if (
        e.defaultPrevented ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        e.target instanceof HTMLInputElement ||
        el.closest('.demo') ||
        document.querySelector('dialog[open]')
      )
        return
      if (e.key === '/') {
        e.preventDefault()
        find.current?.focus()
      } else if (e.key === '0') reset()
      else if (['+', '=', '-'].includes(e.key))
        set((c) => magnify(c, c.zoom * (e.key === '-' ? 0.8 : 1.25)))
    }
    el.addEventListener('wheel', wheel, { passive: false })
    document.addEventListener('keydown', key)
    return () => {
      ro.disconnect()
      el.removeEventListener('wheel', wheel)
      document.removeEventListener('keydown', key)
    }
  }, [])
  function down(e: PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return
    const node = nodes.find(
      (n) => n.id === (e.target as Element).closest<HTMLElement>('.map-dot')?.dataset.point,
    )
    const point = { x: e.clientX, y: e.clientY }
    e.currentTarget.setPointerCapture(e.pointerId)
    pointers.current.set(e.pointerId, point)
    if (pointers.current.size === 2) {
      const [a, b] = Array.from(pointers.current.values())
      pinch.current = {
        distance: separation(pointers.current),
        before: camera,
        at: offset(e.currentTarget, (a.x + b.x) / 2, (a.y + b.y) / 2),
      }
      gesture.current = null
      return
    }
    gesture.current = {
      pointer: e.pointerId,
      start: point,
      origin: { x: node?.x ?? camera.x, y: node?.y ?? camera.y },
      node,
      moved: false,
    }
  }
  function move(e: PointerEvent<HTMLDivElement>) {
    if (!pointers.current.has(e.pointerId)) return
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pinch.current && pointers.current.size === 2) {
      const { distance, before, at } = pinch.current
      set(magnify(before, (before.zoom * separation(pointers.current)) / distance, at))
      return
    }
    const drag = gesture.current
    if (!drag || drag.pointer !== e.pointerId) return
    const dx = e.clientX - drag.start.x,
      dy = e.clientY - drag.start.y
    if (!drag.moved && Math.hypot(dx, dy) < 5) return
    drag.moved = true
    if (drag.node) {
      drag.node.x = drag.origin.x + dx / zoom
      drag.node.y = drag.origin.y + dy / zoom
      paint((i) => i + 1)
    } else set({ x: drag.origin.x + dx, y: drag.origin.y + dy, zoom })
  }
  function release(e: PointerEvent<HTMLDivElement>) {
    pointers.current.delete(e.pointerId)
    if (pointers.current.size < 2) pinch.current = undefined
    const drag = gesture.current
    if (!drag || e.pointerId !== drag.pointer) return
    gesture.current = null
    if (!drag.moved && e.type === 'pointerup') {
      if (drag.node) pick(drag.node)
      else setHover(undefined)
    }
  }
  function pick(n: Dot) {
    if (n.tag) setQuery(n.name === query ? '' : n.name)
    else open(n.id)
  }
  function step(node: Dot, key: string) {
    const vector = (
      { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] } as Record<
        string,
        number[]
      >
    )[key]
    if (!vector) return
    let best = Infinity,
      closest: Dot | undefined
    for (const n of nodes) {
      const x = n.x - node.x,
        y = n.y - node.y
      const projection = x * vector[0] + y * vector[1]
      if (projection <= 0) continue
      const score = (x * x + y * y) / projection
      if (score < best) {
        best = score
        closest = n
      }
    }
    if (closest)
      area.current
        ?.querySelector<HTMLButtonElement>('[data-point="' + CSS.escape(closest.id) + '"]')
        ?.focus({ preventScroll: true })
  }

  const shown = nodes.filter((n) => !n.tag).length
  const links = edges.filter((e) => !e.target.tag).length
  const displayTitle = new Set<string>()
  const boxes: { x: number; y: number; w: number }[] = []
  const score = (n: Dot) =>
    n.id === selected ? 10000 : n.id === current?.id ? 5000 : adjacent.has(n.id) ? 1000 : n.degree
  const scaled = (n: Dot) => n.radius * Math.max(0.63, Math.min(1.45, Math.sqrt(zoom)))
  for (const n of [...nodes].sort((a, b) => score(b) - score(a))) {
    const box = { x: n.x * zoom, y: n.y * zoom + scaled(n) + 16, w: n.w }
    if (
      n.id !== selected &&
      ((graph.dense && zoom < 1.6 && score(n) < 4) ||
        boxes.some((p) => Math.abs(p.y - box.y) < 23 && Math.abs(p.x - box.x) < p.w + box.w))
    )
      continue
    displayTitle.add(n.id)
    boxes.push(box)
  }
  return (
    <section className="graph-view" aria-label="Graph view">
      <div className="map-header">
        <IconButton icon={ArrowLeft} size={19} label="Back to notes" onClick={close} />
        <h2>Graph</h2>
        <span>
          {shown} {shown === 1 ? 'note' : 'notes'} · {links} {links === 1 ? 'link' : 'links'}
        </span>
        <div className="map-filters">
          <button
            aria-pressed={!local}
            onClick={() => {
              setLocal(false)
              reset()
            }}
          >
            Entire vault
          </button>
          <button
            aria-pressed={local}
            disabled={!current}
            onClick={() => {
              setLocal(true)
              reset()
            }}
          >
            This note
          </button>
          <button
            aria-pressed={showTags}
            onClick={() => {
              setShowTags(!showTags)
              reset()
            }}
          >
            <Hash size={14} />
            Tags
          </button>
        </div>
        <div className="graph-find">
          <Search size={16} />
          <input
            ref={find}
            aria-label="Find in graph"
            placeholder="Find a note"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              reset()
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && matches[0]) pick(matches[0])
              if (e.key === 'Escape') {
                e.stopPropagation()
                setQuery('')
                e.currentTarget.blur()
              }
            }}
          />
          {query ? (
            <IconButton
              icon={X}
              size={14}
              label="Clear graph search"
              onClick={() => setQuery('')}
            />
          ) : (
            <kbd>/</kbd>
          )}
        </div>
      </div>
      <div className="graph-stage">
        <div
          ref={area}
          role="group"
          aria-label="Connected notes"
          className={'graph-canvas' + (selected ? ' has-selection' : '')}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={release}
          onPointerCancel={release}
        >
          <svg className="map-lines" aria-hidden="true">
            <g transform={'translate(' + centerX + ' ' + centerY + ') scale(' + zoom + ')'}>
              {edges.map(({ source: a, target: b, bend }, i) => {
                const lit = selected === a.id || selected === b.id
                const direct = current?.id === a.id || current?.id === b.id
                const d = line(a, b, bend ?? (i % 2 === 0 ? 1 : -1) * (0.46 + (i % 5) * 0.11))
                return (
                  <g
                    key={a.id + b.id}
                    className={
                      'map-edge' +
                      (lit ? ' lit' : '') +
                      (b.tag ? ' tagged' : '') +
                      (direct ? ' direct' : '')
                    }
                  >
                    <path d={d} vectorEffect="non-scaling-stroke" />
                    {lit && !graph.dense && (
                      <path
                        className="map-trace"
                        d={d}
                        pathLength="100"
                        vectorEffect="non-scaling-stroke"
                      />
                    )}
                  </g>
                )
              })}
            </g>
          </svg>
          {!!size.width &&
            nodes.map((n, i) => {
              const highlight = selected === n.id
              const muted =
                !!(selected || text) &&
                !highlight &&
                !adjacent.has(n.id) &&
                !(text && matches.includes(n))
              const origin = current?.id === n.id
              const radius = scaled(n)
              const art = n.note?.cover && (origin || !graph.compact) ? n.note.cover : undefined
              const x = centerX + n.x * zoom,
                y = centerY + n.y * zoom
              const display = displayTitle.has(n.id)
              return (
                <button
                  type="button"
                  className={
                    'map-dot' +
                    (highlight ? ' highlight' : '') +
                    (origin ? ' origin' : '') +
                    (n.tag ? ' is-tag' : '') +
                    (art ? ' painted' : '') +
                    (muted ? ' quiet' : '')
                  }
                  key={n.id}
                  onPointerEnter={(e) => {
                    if (e.pointerType === 'mouse' && !gesture.current) setHover(n.id)
                  }}
                  onPointerLeave={() => setHover(undefined)}
                  onFocus={() => setHover(n.id)}
                  onBlur={() => setHover(undefined)}
                  onKeyDown={(e) => {
                    if (e.key.startsWith('Arrow')) {
                      e.preventDefault()
                      step(n, e.key)
                    }
                  }}
                  onClick={(e) => {
                    if (!e.detail) pick(n)
                  }}
                  data-point={n.id}
                  aria-label={n.tag ? 'Filter ' + n.name : 'Open ' + n.name}
                  style={
                    {
                      '--dot': radius * 2 + 'px',
                      '--delay': Math.min(i * 17, 240) + 'ms',
                      left: x,
                      top: y,
                    } as CSSProperties
                  }
                >
                  <span className="map-seed">
                    {art ? (
                      <Artwork id={art} thumb y={n.note?.coverY} />
                    ) : n.tag ? (
                      <Hash size={11} />
                    ) : null}
                  </span>
                  {display && <span className="map-name">{n.caption}</span>}
                </button>
              )
            })}
        </div>
        {(!nodes.length || (text && !matches.length)) && (
          <div className="graph-empty">
            <Waypoints size={26} />
            {text ? 'No matching notes' : 'Create a note to start your graph'}
          </div>
        )}
        {text && matches.length > 0 && (
          <div className="graph-hit">
            <button onClick={() => pick(matches[0])}>
              {matches[0].name} <ArrowUpRight size={14} />
            </button>
          </div>
        )}
      </div>
      <div className="map-foot">
        <div className="map-summary">
          {preview?.note ? (
            <button className="map-preview" key={preview.id} onClick={() => pick(preview)}>
              <strong>{preview.name}</strong>
              <span>{excerpt(preview.note) || 'Blank page'}</span>
            </button>
          ) : graph.total > limit ? (
            <span>Showing {limit} notes. Search to narrow the graph.</span>
          ) : current ? (
            <button onClick={() => open(current.id)}>
              <span className="seed-mark" />
              {title(current.path)}
              <ArrowUpRight size={14} />
            </button>
          ) : null}
        </div>
        {current && suggest && (
          <button className="map-connect" onClick={suggest}>
            <Ink />
            Find connections
          </button>
        )}
        <div className="graph-zoom">
          <IconButton
            icon={Minus}
            size={16}
            label="Zoom out"
            onClick={() => set(magnify(camera, zoom * 0.8))}
          />
          <button onClick={reset}>{Math.round(zoom * 100)}%</button>
          <IconButton
            icon={Plus}
            label="Zoom in"
            onClick={() => set(magnify(camera, zoom * 1.25))}
          />
          <IconButton icon={Focus} label="Fit graph" onClick={reset} />
        </div>
      </div>
    </section>
  )
}
