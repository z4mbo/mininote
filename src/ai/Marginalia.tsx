import {
  useDeferredValue,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import CompareWorker from '../core/discover.worker?worker&inline'
import { eligible, type Relation } from '../core/discover'
import { findQuote } from '../workspace/seek'
import type { WorkspaceActions } from '../workspace/types'
import type { Note } from '../core/model'
import { backlink, observe, related, type Spark } from './sparks'

type Props = Pick<WorkspaceActions, 'book' | 'open' | 'show'> & {
  note: Note
  ask: (prompt: string) => void
  locate: (quote: string) => void
  leaving?: boolean
  children: ReactNode
}

const light = (name: string, ranges: Range[]) =>
  'highlights' in CSS && typeof Highlight !== 'undefined'
    ? ranges.length
      ? CSS.highlights.set(name, new Highlight(...ranges))
      : CSS.highlights.delete(name)
    : undefined

// Remarks beside the open page. A fine thread ties the one at hand to its
// passage, and pointing at either end finds the other. The page is never
// changed. The children stand in when there is nothing to remark on.
export function Marginalia({ book, note, open, show, ask, locate, leaving, children }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const svg = useRef<SVGSVGElement>(null)
  // Undefined while the vault is read, so a remark never swaps after it lands.
  const [vault, read] = useState<Spark | null>()
  const [near, approach] = useState<number>()
  // Counts the times someone picks an end of the thread, to draw it afresh.
  const [pulled, pull] = useState(0)
  const passages = useRef<(Range | undefined)[]>([])
  const page = useDeferredValue(note)

  // Read the other pages once for each page opened, never while writing.
  useEffect(() => {
    const pages = book.state().notes
    const finish = (match?: Relation) =>
      read((match && related(note, match, pages)) ?? backlink(note, pages) ?? null)
    if (!eligible(note)) return read(null)
    let worker: Worker | undefined
    try {
      worker = new CompareWorker()
      worker.onmessage = ({ data }: { data: { results?: Relation[] } }) => finish(data.results?.[0])
      worker.onerror = () => finish()
      worker.postMessage({
        active: note.id,
        pages: pages
          .filter((n) => !n.trashed)
          .map(({ id, path, text, modified }) => ({ id, path, text, modified })),
      })
    } catch {
      finish()
    }
    return () => worker?.terminate()
  }, [book, note.id])

  const sparks = useMemo(() => {
    if (vault === undefined) return []
    // The remark leaves with the words it was about.
    const kept = vault && (!vault.quote || page.text.includes(vault.quote)) ? vault : undefined
    return [kept, ...observe(page)].filter((s) => !!s)
  }, [vault, page])
  const at = near ?? sparks.findLastIndex((s) => !!s.quote)

  // Every cited passage is marked on the page, and answers to the pointer.
  useLayoutEffect(() => {
    const page = box.current?.closest('.workspace')?.querySelector<HTMLElement>('.document-scroll')
    if (!page || leaving) return
    const ranges = sparks.map((s) => (s.quote ? findQuote(page, s.quote, true) : undefined))
    passages.current = ranges
    const under = (e: PointerEvent | MouseEvent) =>
      ranges.findLastIndex(
        (range) =>
          !!range &&
          [...range.getClientRects()].some(
            (r) =>
              e.clientX >= r.left &&
              e.clientX <= r.right &&
              e.clientY >= r.top &&
              e.clientY <= r.bottom,
          ),
      )
    const hover = (e: PointerEvent) => {
      const i = e.buttons ? -1 : under(e)
      if (i >= 0) approach(i)
    }
    const click = (e: MouseEvent) => {
      const i = under(e)
      if (i < 0) return
      approach(i)
      pull((n) => n + 1)
      box.current?.children[i]?.scrollIntoView({ block: 'nearest' })
    }
    page.addEventListener('pointermove', hover)
    page.addEventListener('click', click)
    return () => {
      page.removeEventListener('pointermove', hover)
      page.removeEventListener('click', click)
      passages.current = []
    }
  }, [sparks, leaving])

  const opened = useRef(false)
  useLayoutEffect(() => {
    const layer = svg.current
    const list = box.current
    const item = list?.children[at]
    const desk = list?.closest('.workspace')
    const page = desk?.querySelector('.document-scroll')
    const range = passages.current[at]
    if (!layer) return
    const [path, dot] = layer.children
    layer.style.opacity = '0'
    if (!page || !item || !range) return
    light('mininote-spark', [range])
    light('mininote-cited', passages.current.filter((r) => !!r && r !== range) as Range[])
    let frame = 0
    let drawn = false
    function draw() {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const sheet = page!.getBoundingClientRect()
        const row = item!.getBoundingClientRect()
        const column = list!.getBoundingClientRect()
        const end = [...range!.getClientRects()].at(-1)
        const visible =
          !!end &&
          row.left > sheet.right - 4 &&
          row.top > column.top - 4 &&
          row.top < column.bottom - 20 &&
          end.top > sheet.top + 8 &&
          end.bottom < Math.min(sheet.bottom, innerHeight) - 8 &&
          !desk!.hasAttribute('data-sliding')
        layer!.style.opacity = visible ? '1' : '0'
        if (!visible) return
        // On a phone the words are off to the side, so the thread leaves the
        // edge of the paper level with their line.
        const x = end.right > 12 ? Math.round(end.right) + 5 : sheet.right - 7
        const y = Math.round(end.bottom) - 5
        const [x2, y2] = [row.left, row.top + 9]
        // Level with the line until the paper ends, then one easy bend.
        const turn = Math.max(x, Math.min(sheet.right - 84, x2 - 60))
        const middle = (turn + x2) / 2
        path.setAttribute('d', `M${x} ${y}H${turn}C${middle} ${y} ${middle} ${y2} ${x2} ${y2}`)
        dot.setAttribute('cx', String(x))
        dot.setAttribute('cy', String(y))
        if (!drawn && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
          // The nib touches down, then the line runs out to the remark.
          const duration = opened.current ? 520 : 950
          dot.animate([{ r: '0px' }, { r: '3.4px', offset: 0.6 }, { r: '2px' }], {
            duration: duration / 3,
            easing: 'ease-out',
          })
          path.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], {
            duration,
            delay: duration / 8,
            fill: 'backwards',
            easing: 'cubic-bezier(.45,.05,.2,1)',
          })
        }
        opened.current = drawn = true
      })
    }
    // The page is still sliding aside when the assistant first opens.
    const timer = setTimeout(draw, opened.current ? 0 : 700)
    const settle = () => {
      if (drawn) draw()
    }
    const observer = new ResizeObserver(settle)
    observer.observe(page)
    window.addEventListener('scroll', settle, true)
    window.addEventListener('resize', settle)
    // The sheet leans while a corner is hovered, and later returns.
    window.addEventListener('transitionend', settle)
    return () => {
      clearTimeout(timer)
      cancelAnimationFrame(frame)
      observer.disconnect()
      window.removeEventListener('scroll', settle, true)
      window.removeEventListener('resize', settle)
      window.removeEventListener('transitionend', settle)
      light('mininote-spark', [])
      light('mininote-cited', [])
    }
  }, [sparks, at, pulled, leaving])

  if (vault !== undefined && !sparks.length) return children
  return (
    <>
      <h3 className="sr-only">In the margin</h3>
      <div className="sparks" ref={box} role="group" aria-label="In the margin">
        {sparks.map((s, i) => {
          const words = (
            <>
              {s.before}
              {s.word && <mark>{s.word}</mark>}
              {s.after}
            </>
          )
          return (
            <article
              key={s.label}
              className={i === at ? 'near' : undefined}
              onPointerEnter={() => approach(i)}
              onFocus={() => approach(i)}
            >
              <h4>{s.label}</h4>
              <p>
                {s.quote ? (
                  <button
                    type="button"
                    title="Show on the page"
                    onClick={() => {
                      pull((n) => n + 1)
                      locate(s.quote!)
                    }}
                  >
                    {words}
                  </button>
                ) : (
                  words
                )}
              </p>
              <div>
                {s.note && (
                  <button
                    type="button"
                    onClick={() => open(s.note!.id, s.link && s.word ? [s.word] : [])}
                  >
                    Open
                  </button>
                )}
                {s.link && (
                  <button type="button" onClick={() => show('discover')}>
                    Link these notes
                  </button>
                )}
                {s.act && (
                  <button type="button" onClick={() => (s.ask ? ask(s.ask) : locate(s.quote!))}>
                    {s.act}
                  </button>
                )}
              </div>
            </article>
          )
        })}
      </div>
      {createPortal(
        <svg className="margin-thread spark-thread" ref={svg} aria-hidden="true">
          <path pathLength={1} strokeDasharray="1" fill="none" stroke="currentColor" />
          <circle fill="currentColor" r={2} />
        </svg>,
        document.body,
      )}
    </>
  )
}
