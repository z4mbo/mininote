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
import { backlink, observe, related, standing, type Spark } from './sparks'

type Props = Pick<WorkspaceActions, 'book' | 'open' | 'show'> & {
  note: Note
  ask: (prompt: string) => void
  locate: (quote: string) => void
  source: boolean
  hushed: boolean
  leaving?: boolean
  children: ReactNode
}

const light = (name: string, ranges: Range[]) =>
  'highlights' in CSS && typeof Highlight !== 'undefined'
    ? ranges.length
      ? CSS.highlights.set(name, new Highlight(...ranges))
      : CSS.highlights.delete(name)
    : undefined
// The same remark, though its words or its count have changed.
const same = (s: Spark) => s.act ?? s.note?.id ?? s.label
// Words need this much of the screen to hold a thread.
const edge = 12
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches
const moves = (el?: Element | null) => !!el?.getAnimations().some((a) => a.playState === 'running')
// Where the line these words end on runs out, if it goes on after them.
function beyond(range: Range, { right, top, bottom }: DOMRect) {
  const at = range.endContainer.parentElement!
  const block = at.closest('tr') ?? at.closest('p, li, h1, h2, h3, h4, h5, h6')
  if (!block?.lastChild) return 0
  const rest = range.cloneRange()
  rest.collapse()
  rest.setEndAfter(block.lastChild)
  return Math.max(
    0,
    ...[...rest.getClientRects()]
      .filter((r) => r.width > 1 && r.right > right + 1 && r.top < bottom && r.bottom > top)
      .map((r) => r.right),
  )
}

// Remarks beside the open page. A fine thread ties the one at hand to its
// passage, and pointing at either end finds the other. The page is never
// changed. The children stand in when there is nothing to remark on.
export function Marginalia({
  book,
  note,
  open,
  show,
  ask,
  locate,
  source,
  hushed,
  leaving,
  children,
}: Props) {
  const box = useRef<HTMLDivElement>(null)
  const svg = useRef<SVGSVGElement>(null)
  // Undefined while the vault is read, so a remark never swaps after it lands.
  const [vault, read] = useState<Spark | null>()
  const [near, approach] = useState<number>()
  const dimmed = useRef(false)
  // Counts the times someone picks an end of the thread, to draw it afresh.
  const [pulled, pull] = useState(0)
  const passages = useRef<(Range | undefined)[]>([])
  const page = useDeferredValue(note)
  const notes = useDeferredValue(book.state().notes)

  // Read the other pages once for each page opened, never while writing.
  useEffect(() => {
    const pages = book.state().notes
    const finish = (matches: Relation[] = []) =>
      read(
        matches.map((match) => related(note, match, pages)).find(Boolean) ??
          backlink(note, pages) ??
          null,
      )
    if (!eligible(note)) return read(null)
    let worker: Worker | undefined
    try {
      worker = new CompareWorker()
      worker.onmessage = ({ data }: { data: { results?: Relation[] } }) => finish(data.results)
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
    return [vault && standing(vault, page, notes), ...observe(page)].filter((s) => !!s)
  }, [vault, page, notes])
  const at = near !== undefined && sparks[near] ? near : sparks.findLastIndex((s) => !!s.quote)
  const current = sparks[at] && same(sparks[at])

  // Every cited passage is marked on the page, and answers to the pointer.
  useLayoutEffect(() => {
    const page = box.current?.closest('.workspace')?.querySelector<HTMLElement>('.document-scroll')
    if (!page || leaving) return
    const ranges = sparks.map((s) => (s.quote ? findQuote(page, s.quote, true) : undefined))
    passages.current = ranges
    // Begin with words that are in view. Another note that shares them comes
    // before what the page already says.
    const inside = (el: Element | Range, { top, bottom }: DOMRect) => {
      const box = el.getBoundingClientRect()
      return box.top > top - 4 && box.bottom < Math.min(bottom, innerHeight)
    }
    const list = box.current!
    const ready = ranges.flatMap((range, i) =>
      range && inside(list.children[i].firstElementChild!, list.getBoundingClientRect()) ? [i] : [],
    )
    const sheet = page.getBoundingClientRect()
    const seen = ready.filter((i) => inside(ranges[i]!, sheet))
    // A small sheet goes aside by the width of this leaf, and some words with it.
    const leaf = list.closest<HTMLElement>('.assistant')!
    const gone = leaf.parentElement!.offsetWidth < 1000 ? sheet.left + leaf.offsetWidth : -Infinity
    const stay = seen.filter((i) =>
      [...ranges[i]!.getClientRects()].some((r) => r.right - gone > edge),
    )
    const pick = (list: number[]) => list.find((i) => sparks[i].note) ?? list.at(-1)
    const first = pick(stay) ?? pick(seen) ?? ready[0]
    approach((i) => i ?? first)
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
  }, [sparks, source, leaving])

  const [born] = useState(() => performance.now())
  const drawn = useRef('')
  useLayoutEffect(() => {
    const layer = svg.current
    const list = box.current
    const item = list?.children[at]
    const desk = list?.closest('.workspace')
    const page = desk?.querySelector('.document-scroll')
    const prose = page?.querySelector('.prose')
    const range = passages.current[at]
    if (!layer) return
    // The marks go with the remarks while the commands cover them.
    if (hushed) return
    light('mininote-cited', passages.current.filter((r) => !!r && r !== range) as Range[])
    const [path, dot] = layer.children as unknown as SVGGraphicsElement[]
    // It is drawn once for each remark, and only follows along afterwards.
    const name = current + ' ' + pulled
    if (!range || drawn.current !== name) layer.style.opacity = '0'
    if (!page || !item || !range) return () => light('mininote-cited', [])
    light('mininote-spark', [range])
    let frame = 0
    let ready = false
    function draw() {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        // The sheet or the remark may still be settling, and the thread goes along.
        if ([page!.closest('.work-area'), list!.closest('.assistant'), item!].some(moves)) draw()
        const sheet = page!.getBoundingClientRect()
        const row = item!.getBoundingClientRect()
        const column = list!.getBoundingClientRect()
        const words = [...range!.getClientRects()]
        const last = words.at(-1)
        // Where the sentence goes on beside the last word, or the word is off to
        // the side, the thread leaves from a line above. Failing that, it starts
        // where the sentence leaves the line.
        const blocked = last && beyond(range!, last)
        const free =
          last &&
          (blocked || last.right <= edge) &&
          words.findLast((r) => r.bottom < last.top + 4 && r.right > edge)
        const end = free || last
        const bottom = Math.min(sheet.bottom, innerHeight)
        const below = !!end && end.bottom > bottom - 8
        const above = !!end && end.top < sheet.top + 8
        // On a small screen the words slide off with the page. With nothing left
        // to tie, there is no thread.
        const visible =
          !!end &&
          end.right > edge &&
          (sheet.left >= 0 || !(below || above)) &&
          row.left > sheet.right - 4 &&
          row.top > column.top - 4 &&
          row.top < column.bottom - 20 &&
          !desk!.hasAttribute('data-sliding')
        layer!.style.opacity = visible ? '1' : '0'
        if (!visible) return
        const [x2, y2] = [row.left, row.top + 9]
        const margin = (prose ?? page!).getBoundingClientRect().right
        const x = Math.round((!free && blocked) || end.right) + 5
        const y = Math.round(end.bottom) - 5
        // Level with the line until the text ends, then one easy bend.
        const bend = Math.max(x, Math.min(Math.max(sheet.right - 84, margin + 6), x2 - 40))
        const middle = (bend + x2) / 2
        const fresh = drawn.current !== name && !still()
        // The last thread lets go while this one is drawn, as far as it had got.
        if (fresh && drawn.current) {
          const last = layer!.cloneNode(true) as SVGSVGElement
          const { opacity } = getComputedStyle(layer!)
          last.classList.replace('spark-thread', 'last-thread')
          ;(last.children[0] as SVGElement).style.strokeDashoffset =
            getComputedStyle(path).strokeDashoffset
          layer!.after(last)
          last.animate({ opacity: [opacity, 0] }, 140).onfinish = () => last.remove()
        }
        path.setAttribute(
          'd',
          below || above
            ? // Out of view, the words are still somewhere past this edge.
              `M${bend} ${below ? bottom : sheet.top}Q${bend} ${y2} ${x2} ${y2}`
            : `M${x} ${y}H${bend}C${middle} ${y} ${middle} ${y2} ${x2} ${y2}`,
        )
        dot.setAttribute('cx', String(x))
        dot.setAttribute('cy', String(y))
        dot.style.display = below || above ? 'none' : ''
        if (fresh) {
          // The nib touches down, then the line runs out to the remark.
          const duration = drawn.current ? 520 : 640
          layer!.animate({ opacity: [1, 1] }, 300)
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
        drawn.current = name
      })
    }
    // The page is still sliding aside when the assistant first opens.
    const timer = setTimeout(
      () => {
        ready = true
        draw()
      },
      still() ? 0 : born + 340 - performance.now(),
    )
    const settle = () => {
      if (ready) draw()
    }
    const observer = new ResizeObserver(settle)
    observer.observe(page)
    observer.observe(list!)
    window.addEventListener('scroll', settle, true)
    window.addEventListener('resize', settle)
    // The sheet leans while a corner is hovered, and later returns. The remarks
    // may still be rising when the thread is first drawn.
    window.addEventListener('transitionend', settle)
    window.addEventListener('animationend', settle)
    return () => {
      clearTimeout(timer)
      cancelAnimationFrame(frame)
      observer.disconnect()
      window.removeEventListener('scroll', settle, true)
      window.removeEventListener('resize', settle)
      window.removeEventListener('transitionend', settle)
      window.removeEventListener('animationend', settle)
      light('mininote-spark', [])
      light('mininote-cited', [])
    }
  }, [sparks, at, current, pulled, source, leaving, hushed])

  if (vault !== undefined && !sparks.length) return children
  return (
    <>
      <h3 className="sr-only">In the margin</h3>
      <div
        className={'sparks' + (hushed ? ' hushed' : '')}
        ref={box}
        role="group"
        aria-label="In the margin"
        // A press beside the open commands only closes them. They are gone by
        // the time it ends, and the remark beneath is lit again.
        onPointerDownCapture={() => (dimmed.current = hushed)}
        onClickCapture={(e) => {
          if (dimmed.current && e.detail) e.stopPropagation()
          dimmed.current = false
        }}
      >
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
              key={same(s)}
              className={i === at ? 'near' : undefined}
              onPointerEnter={() => approach(i)}
              onFocus={() => approach(i)}
            >
              <h4>{s.label}</h4>
              <p dir="auto">
                {s.quote ? (
                  <button
                    type="button"
                    dir="auto"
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
        <svg
          className={'margin-thread spark-thread' + (leaving || hushed ? ' hushed' : '')}
          ref={svg}
          aria-hidden="true"
        >
          <path pathLength={1} strokeDasharray="1" fill="none" stroke="currentColor" />
          <circle fill="currentColor" r={2} />
        </svg>,
        document.body,
      )}
    </>
  )
}
