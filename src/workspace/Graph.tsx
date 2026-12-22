import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
} from 'react'
import {
  ArrowLeft,
  ArrowUpRight,
  Focus,
  Hash,
  Minus,
  Plus,
  Search,
  Route,
  Waypoints,
  X,
} from 'lucide-react'
import type { Note } from '../core/model'
import { graphData } from '../core/links'
import { dirname, title } from '../core/paths'
import { matchGraph, pathsFrom } from '../core/trails'
import { Trail } from './Trail'
import { IconButton, leaves } from '../ui'
import { Ink } from '../ai/Ink'
import { Artwork } from './Covers'
import { captions, radius as projectedRadius } from './captions'
import { layout, limit, line, type Dot } from './layout'
import './graph.css'

type GraphProps = {
  notes: Note[]
  current?: Note
  covered?: boolean
  open: (id: string) => void
  close: () => void
  create?: () => void
  suggest?: () => void
  write?: (notes: Note[]) => void
  link?: (source: Note, text: string) => void
}
type Point = { x: number; y: number }
type Camera = Point & { zoom: number }
const start: Camera = { x: 0, y: 0, zoom: 1 }
// A stable ref callback: it runs when the heading mounts, never on a render.
const arrive = (heading: HTMLElement | null) => heading?.focus({ preventScroll: true })
function excerpt(note: Note) {
  return note.text
    .replace(/^---\r?\n[\s\S]*?\n---\s*/, '')
    .replace(/^\s*(#+|- \[[ x]\]|>|-)\s*/gm, '')
    .replace(/[*_[\]~]+/g, '')
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, 170)
}
/** A name hides the lines behind it, and a wedge back into its dot, where a line
 * on its way under the name would show as a crumb. */
function nameplate({ left, top }: { left: number; top: number }) {
  const corners = ['0 0', '100% 0', '100% calc(100% + 3px)', '0 calc(100% + 3px)']
  const side = top > 0 ? 1 : top < 0 ? 3 : left < 0 ? 2 : 4
  corners.splice(side, 0, `calc(50% - ${left}px) calc(50% - ${top}px)`)
  return 'polygon(' + corners.join() + ')'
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
export function Graph({
  notes,
  current,
  covered,
  open,
  close,
  create,
  suggest,
  link,
  write,
}: GraphProps) {
  const [showTags, setShowTags] = useState(false)
  const [local, setLocal] = useState(false)
  const [query, setQuery] = useState('')
  const [tracing, trace] = useState(false)
  const [origin, begin] = useState<string>()
  const [destination, end] = useState<string>()
  const [changing, change] = useState(false)
  const [origins, launch] = useState<Map<string, DOMRect>>()
  const [row, cursor] = useState(0)
  const [filtered, filter] = useState('')
  const [expanded, expand] = useState(false)
  const results = useRef<HTMLDivElement>(null)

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
  const from = (origin && raw.byId.get(origin)) || current || raw.live[0]
  const to =
    tracing && destination && destination !== from?.id ? raw.byId.get(destination) : undefined
  const root = tracing ? from?.id : current?.id
  const trail = useMemo(
    () => (tracing && root ? pathsFrom(raw, root) : undefined),
    [raw, tracing, root],
  )
  const route = useMemo(() => (to && trail ? trail(to.id) : []), [to, trail])
  const focus = local && !tracing ? current?.id : undefined
  const large = raw.live.length > limit
  const options = useMemo(() => {
    if (!text) return []
    return matchGraph(raw, text, focus).filter((n) => !tracing || changing || n.id !== root)
  }, [raw, text, focus, tracing, changing, root])
  useEffect(() => {
    if (!large || !text) {
      filter('')
      return
    }
    const timer = setTimeout(() => filter(text), 165)
    return () => clearTimeout(timer)
  }, [text, large])
  const candidates = useMemo(
    () => (filtered && large ? matchGraph(raw, filtered, focus) : undefined),
    [filtered, large, raw, focus],
  )
  const graph = useMemo(
    () => layout(raw, { ...size, tags: showTags && !tracing, current: root, focus, candidates }),
    [raw, size, showTags, tracing, root, focus, candidates],
  )
  const { nodes, edges } = graph
  const { zoom } = camera
  const matches = useMemo(() => new Set(options.map((n) => n.id)), [options])
  const hits = options.slice(0, 30)
  const result = hits[row] ?? hits[0]
  const listOpen = expanded && !!text
  useEffect(() => {
    if (listOpen)
      results.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' })
  }, [listOpen, row, text])
  const selected = hover || result?.id
  const preview = selected && raw.byId.get(selected)
  const adjacent = new Set<string>()
  const chain = useMemo(
    () => (selected && trail && !changing ? trail(selected) : []),
    [trail, selected, changing],
  )
  const steps = new Map(chain.map((n, i) => [n.id, i]))
  if (tracing && !changing) {
    for (const n of chain) adjacent.add(n.id)
    if (root) adjacent.add(root)
  } else if (selected)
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
  function clearSearch() {
    setQuery('')
    filter('')
    cursor(0)
    expand(false)
    setHover(undefined)
  }
  function choose(id: string) {
    if (!tracing) {
      open(id)
      return
    }
    if (changing) {
      begin(id)
      change(false)
    } else if (root !== id) {
      const starts = new Map<string, DOMRect>()
      if (!to && root && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        const ids = new Set((trail?.(id) ?? []).slice(0, 6).map((n) => n.id))
        ids.add(id)
        ids.add(root)
        for (const dot of area.current?.querySelectorAll<HTMLElement>('.map-dot') ?? []) {
          const key = dot.dataset.point!
          if (ids.has(key)) starts.set(key, dot.firstElementChild!.getBoundingClientRect())
        }
      }
      launch(starts)
      end(id)
    }
    clearSearch()
    reset()
    find.current?.blur()
  }
  function mode(where: 'vault' | 'local' | 'trace') {
    trace(where === 'trace')
    setLocal(where === 'local')
    begin(undefined)
    end(undefined)
    change(false)
    clearSearch()
    reset()
  }
  function rewind() {
    if (to) {
      end(undefined)
      clearSearch()
      reset()
    } else if (changing) {
      change(false)
      clearSearch()
    } else if (tracing) mode('vault')
    else close()
  }
  // The heading has the focus from the first moment, and so do its keys.
  useLayoutEffect(() => {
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
    if (n.tag) {
      setQuery(n.name === query ? '' : n.name)
      cursor(0)
      expand(false)
      reset()
    } else if (tracing && n.id === root && !changing) {
      change(true)
      setHover(undefined)
    } else choose(n.id)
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
  const labels = captions(nodes, {
    ...size,
    centerX,
    centerY,
    zoom,
    current: root,
    selected,
    adjacent,
    dense: graph.dense,
  })
  return (
    <main
      ref={leaves}
      className={'graph-view' + (tracing ? ' tracing' : '') + (to ? ' route-open' : '')}
      aria-label="Graph view"
      inert={covered}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !e.defaultPrevented) {
          e.preventDefault()
          e.stopPropagation()
          rewind()
        }
      }}
    >
      <div className="map-header">
        {tracing && (
          <IconButton icon={ArrowLeft} size={19} label="Back to graph" onClick={rewind} />
        )}
        <h1 ref={arrive} tabIndex={-1}>
          Graph
        </h1>
        <span>
          {!!size.width && (
            <>
              {shown} {shown === 1 ? 'note' : 'notes'}, {links} {links === 1 ? 'link' : 'links'}
            </>
          )}
        </span>
        <div className="map-filters">
          <button aria-pressed={!local && !tracing} onClick={() => mode('vault')}>
            Entire vault
          </button>
          <button aria-pressed={local} disabled={!current} onClick={() => mode('local')}>
            This note
          </button>
          <button
            aria-pressed={showTags && !tracing}
            onClick={() => {
              if (tracing) mode('vault')
              setShowTags(tracing || !showTags)
              reset()
            }}
          >
            <Hash size={14} />
            Tags
          </button>
          <button
            aria-pressed={tracing}
            disabled={raw.live.length < 2}
            onClick={() => mode(tracing ? 'vault' : 'trace')}
          >
            <Route size={15} /> Paths
          </button>
        </div>
        <div
          className="graph-find"
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget)) expand(false)
          }}
        >
          <Search size={16} />
          <input
            ref={find}
            aria-label="Find in graph"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={listOpen}
            aria-controls={listOpen ? 'graph-matches' : undefined}
            aria-activedescendant={listOpen && result ? 'hit-' + result.id : undefined}
            autoComplete="off"
            maxLength={180}
            onFocus={() => expand(true)}
            placeholder={tracing ? (changing ? 'Start at…' : 'End at…') : 'Find a note'}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              cursor(0)
              expand(true)
              reset()
            }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return
              if (e.key === 'Enter' && result) {
                e.preventDefault()
                choose(result.id)
              }
              if (['ArrowDown', 'ArrowUp'].includes(e.key) && hits.length) {
                e.preventDefault()
                expand(true)
                cursor(
                  (hits.indexOf(result) + (e.key === 'ArrowDown' ? 1 : -1) + hits.length) %
                    hits.length,
                )
              }
              if (e.key === 'Escape' && query) {
                e.stopPropagation()
                clearSearch()
                e.currentTarget.blur()
              }
            }}
          />
          {query ? (
            <IconButton
              icon={X}
              size={14}
              label="Clear graph search"
              onClick={() => {
                clearSearch()
                find.current?.focus()
              }}
            />
          ) : (
            <kbd>/</kbd>
          )}
          {listOpen && (
            <div ref={results} role="listbox" id="graph-matches" aria-label="Matching notes">
              {hits.map((n) => (
                <button
                  type="button"
                  role="option"
                  tabIndex={-1}
                  aria-selected={n === result}
                  id={'hit-' + n.id}
                  key={n.id}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => choose(n.id)}
                >
                  {n.cover ? (
                    <Artwork id={n.cover} thumb y={n.coverY} />
                  ) : (
                    <span className="hit-marker" />
                  )}
                  <span>
                    <strong>{title(n.path)}</strong>
                    <small>{dirname(n.path) || 'Vault root'}</small>
                  </span>
                  <ArrowUpRight size={14} />
                </button>
              ))}
              {!hits.length && <p>No matching notes</p>}
              {options.length > hits.length && (
                <p>
                  Showing {hits.length} of {options.length}. Keep typing to narrow.
                </p>
              )}
            </div>
          )}
        </div>
      </div>
      <div className="graph-stage">
        <div
          ref={area}
          role="group"
          inert={!!to}
          aria-label="Connected notes"
          className={
            'graph-canvas' + (selected ? ' has-selection' : '') + (graph.dense ? ' dense' : '')
          }
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={release}
          onPointerCancel={release}
        >
          <svg className="map-lines" aria-hidden="true">
            <g transform={'translate(' + centerX + ' ' + centerY + ') scale(' + zoom + ')'}>
              {edges.map(({ source: a, target: b, bend }, i) => {
                const lit = tracing
                  ? steps.has(a.id) &&
                    steps.has(b.id) &&
                    Math.abs(steps.get(a.id)! - steps.get(b.id)!) === 1
                  : selected === a.id || selected === b.id
                const direct = root === a.id || root === b.id
                const d = line(a, b, bend ?? (i % 2 === 0 ? 1 : -1) * (0.46 + (i % 5) * 0.11))
                return (
                  <g
                    key={a.id + b.id}
                    style={
                      tracing && lit
                        ? ({
                            '--step': Math.min(steps.get(a.id)!, steps.get(b.id)!),
                          } as CSSProperties)
                        : undefined
                    }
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
                !(text && matches.has(n.id))
              const origin = root === n.id
              const radius = projectedRadius(n, zoom)
              const art = n.note?.cover && (origin || !graph.compact) ? n.note.cover : undefined
              const x = centerX + n.x * zoom,
                y = centerY + n.y * zoom
              const display = labels.get(n.id)
              return (
                <button
                  type="button"
                  className={
                    'map-dot' +
                    (highlight ? ' highlight' : '') +
                    (tracing && steps.has(n.id) ? ' on-route' : '') +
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
                  aria-label={
                    n.tag
                      ? 'Filter ' + n.name
                      : (tracing
                          ? changing
                            ? 'Start at '
                            : origin
                              ? 'Change start from '
                              : 'Trace to '
                          : 'Open ') + n.name
                  }
                  style={
                    {
                      '--dot': radius * 2 + 'px',
                      // The open note first, and its lines run out to the others.
                      '--delay': (origin ? 0 : 60 + Math.min(i * 10, 180)) + 'ms',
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
                  {display && (
                    <span
                      className="map-name"
                      style={{
                        left: 'calc(50% + ' + display.left + 'px)',
                        top: 'calc(50% + ' + display.top + 'px)',
                        transform: 'translate(-50%,-50%)',
                        maxWidth: display.max,
                        clipPath: nameplate(display),
                      }}
                    >
                      {n.name}
                    </span>
                  )}
                </button>
              )
            })}
        </div>
        {!!size.width && !to && !listOpen && (!nodes.length || (text && !matches.size)) && (
          <div className="graph-empty">
            <Waypoints size={26} />
            {text ? 'No matching notes' : 'Create a note to start your graph'}
            {!text && create && (
              <button className="button primary" onClick={create}>
                <Plus /> New note
              </button>
            )}
          </div>
        )}
      </div>
      {to && from && (
        <Trail
          key={from.id + to.id}
          origins={origins}
          graph={raw}
          start={from}
          end={to}
          route={route}
          size={size}
          reset={rewind}
          open={open}
          write={write}
          link={link}
        />
      )}
      {!to && (
        <div className="map-foot">
          {tracing && from ? (
            <div className="trail-hint">
              <button
                onClick={() => {
                  change(!changing)
                  clearSearch()
                }}
                title={from.path}
              >
                <span className="seed-mark" />
                <span>{changing ? 'Cancel' : title(from.path)}</span>
                {!changing && <span>Change</span>}
              </button>
              <span aria-live="polite">
                {changing
                  ? 'Pick a starting note'
                  : preview && selected !== root
                    ? chain.length
                      ? chain.length -
                        1 +
                        (chain.length === 2 ? ' link' : ' links') +
                        ' to ' +
                        title(preview.path)
                      : 'No path to ' + title(preview.path)
                    : 'Pick a destination on the map or search'}
              </span>
            </div>
          ) : (
            <>
              <div className="map-summary">
                {preview ? (
                  <button
                    className="map-preview"
                    key={preview.id}
                    onClick={() => choose(preview.id)}
                  >
                    <strong>{title(preview.path)}</strong>
                    <span>{excerpt(preview) || 'Blank page'}</span>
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
                  Related notes
                </button>
              )}
            </>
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
      )}
    </main>
  )
}
