import { useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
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
}

// Remarks beside the open page. A fine thread ties the one at hand to its
// passage, and the page itself is never changed.
export function Marginalia({ book, note, open, show, ask, locate, leaving }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const svg = useRef<SVGSVGElement>(null)
  // Undefined while the vault is read, so a remark never swaps after it lands.
  const [vault, read] = useState<Spark | null>()
  const [near, approach] = useState<number>()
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
    return [kept, observe(page)].filter((s) => !!s)
  }, [vault, page])
  const at = near ?? sparks.findLastIndex((s) => !!s.quote)
  const quote = sparks[at]?.quote

  useLayoutEffect(() => {
    const layer = svg.current!
    const [path, dot] = layer.children
    const desk = box.current?.closest('.workspace')
    const page = desk?.querySelector('.document-scroll')
    const item = box.current?.children[at]
    const range = page && quote && !leaving ? findQuote(page, quote, true) : undefined
    layer.style.opacity = '0'
    if (!page || !item || !range) return
    const highlight = 'highlights' in CSS && typeof Highlight !== 'undefined'
    if (highlight) CSS.highlights.set('mininote-spark', new Highlight(range))
    let frame = 0
    let drawn = false
    function draw() {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const sheet = page!.getBoundingClientRect()
        const row = item!.getBoundingClientRect()
        const end = [...range!.getClientRects()].at(-1)
        const visible =
          !!end &&
          sheet.left >= 0 &&
          row.left > sheet.right - 4 &&
          end.top > sheet.top + 8 &&
          end.bottom < sheet.bottom - 8 &&
          !desk!.hasAttribute('data-sliding')
        layer.style.opacity = visible ? '1' : '0'
        if (!visible) return
        const x = Math.round(end.right) + 5,
          y = Math.round(end.bottom) - 5
        const [x2, y2] = [row.left - 7, row.top + 9]
        // Level with the line until the paper ends, then one easy bend.
        const turn = Math.max(x + 8, sheet.right - 84)
        const middle = (turn + x2) / 2
        path.setAttribute('d', `M${x} ${y}H${turn}C${middle} ${y} ${middle} ${y2} ${x2} ${y2}`)
        dot.setAttribute('cx', String(x))
        dot.setAttribute('cy', String(y))
        if (!drawn && !matchMedia('(prefers-reduced-motion: reduce)').matches)
          path.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], {
            duration: 620,
            easing: 'cubic-bezier(.3,.1,.2,1)',
          })
        drawn = true
      })
    }
    // The page is still sliding aside when the assistant first opens.
    const timer = setTimeout(draw, near === undefined ? 700 : 0)
    const settle = () => {
      if (drawn) draw()
    }
    const observer = new ResizeObserver(settle)
    observer.observe(page)
    window.addEventListener('scroll', settle, true)
    window.addEventListener('resize', settle)
    return () => {
      clearTimeout(timer)
      cancelAnimationFrame(frame)
      observer.disconnect()
      window.removeEventListener('scroll', settle, true)
      window.removeEventListener('resize', settle)
      if (highlight) CSS.highlights.delete('mininote-spark')
    }
  }, [sparks, at, quote, leaving])

  return (
    <>
      <div className="sparks" ref={box} role="group" aria-label="In the margin">
        {sparks.map((s, i) => (
          <article
            key={s.label}
            className={i === at ? 'near' : undefined}
            onPointerEnter={() => approach(i)}
            onFocus={() => approach(i)}
          >
            <h4>{s.label}</h4>
            <p>
              {s.before}
              {s.word && <mark>{s.word}</mark>}
              {s.after}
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
        ))}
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
