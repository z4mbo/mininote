import { useLayoutEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { thread } from '../core/thread'
import { wordPattern } from '../core/markdown'
import type { Mark } from './corrections'

// CSS Highlights draw on the text without touching ProseMirror's DOM, history
// or selection. The thread appears only for the item being reviewed.
export function Margins({
  terms,
  selected,
  focus,
}: {
  terms: Mark[]
  selected: boolean[]
  focus: number
}) {
  const local = useRef<HTMLSpanElement>(null)
  const svg = useRef<SVGSVGElement>(null)
  const path = useRef<SVGPathElement>(null)
  const point = useRef<SVGCircleElement>(null)
  const state = useRef({ selected, focus })
  const repaint = useRef<(() => void) | null>(null)
  useLayoutEffect(() => {
    state.current = { selected, focus }
    repaint.current?.()
  }, [selected, focus])
  // Changing the active line only repaints existing ranges. An editor
  // mutation or a new set of suggestions invalidates their positions.
  useLayoutEffect(() => {
    const root = local.current?.closest('.workspace')
    const editor = root?.querySelector<HTMLElement>('.paper .prose')
    const scroll = root?.querySelector('.document-scroll')
    const list = local.current?.closest<HTMLElement>('.ai-scroll')
    const layer = svg.current!,
      line = path.current!,
      dot = point.current!
    layer.style.visibility = 'hidden'
    if (!editor || !scroll || !list) return
    const words = terms
      .map((t) => (t.anchor || t.title).trim())
      .map((name, i) =>
        name && name.length <= 120 ? wordPattern(name, !!terms[i].occurrence) : null,
      )
    const exact = terms.some((t) => !!t.occurrence)
    const ranges = new Map<number, Range>()
    const highlight = 'highlights' in CSS && typeof Highlight !== 'undefined'
    let frame = 0,
      previous = ''
    function measure() {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const { focus } = state.current
        const range = ranges.get(focus)
        const target = list!.querySelector<HTMLElement>('[data-term="' + focus + '"] label')
        const textBounds = scroll!.getBoundingClientRect()
        const row = target?.getBoundingClientRect()
        const panel = list!.getBoundingClientRect()
        const anchor = range?.getClientRects()[0]
        if (
          !anchor ||
          !row ||
          panel.left < textBounds.right - 4 ||
          anchor.top < textBounds.top ||
          anchor.bottom > textBounds.bottom - 75 ||
          row.top < panel.top ||
          row.bottom > panel.bottom - 30
        ) {
          layer.style.visibility = 'hidden'
          return
        }
        layer.style.visibility = 'visible'
        const x = Math.round(anchor.right) + 2,
          y = Math.round(anchor.bottom) + 2
        const x2 = Math.round(row.left) - 8,
          y2 = Math.round(row.top + row.height / 2)
        const d = thread(x, y, x2, y2, textBounds.right)
        dot.setAttribute('cx', String(x))
        dot.setAttribute('cy', String(y))
        line.setAttribute('d', d)
        if (!previous && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
          line.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], {
            duration: 420,
            easing: 'cubic-bezier(.15,.55,.3,1)',
          })
        }
        previous = d
      })
    }
    function find() {
      ranges.clear()
      const seen = terms.map(() => 0)
      const walker = document.createTreeWalker(editor!, NodeFilter.SHOW_TEXT)
      let node = walker.nextNode()
      while (node && (exact || ranges.size < terms.length)) {
        if (
          node.textContent &&
          !node.parentElement?.closest(
            'label,[contenteditable=false],.sr-only,pre,code,a,.wiki-link,.wiki-delimiter,.wiki-punctuation,.katex,.embedded-picture,.co-caret,[aria-hidden=true]',
          )
        ) {
          const text = node.textContent
          words.forEach((word, index) => {
            const hit = terms[index].occurrence
            if (!word || (!hit && ranges.has(index))) return
            const add = (match: RegExpExecArray) => {
              const mark = document.createRange()
              mark.setStart(node!, match.index)
              mark.setEnd(node!, match.index + match[0].length)
              ranges.set(index, mark)
            }
            if (hit) {
              for (const m of text.matchAll(word)) if (seen[index]++ === hit.index) add(m)
            } else {
              const m = word.exec(text)
              if (m) add(m)
            }
          })
        }
        node = walker.nextNode()
      }
      if (exact)
        terms.forEach((t, i) => {
          if (t.occurrence && seen[i] !== t.occurrence.count) ranges.delete(i)
        })
      paint()
    }
    function paint() {
      const { selected, focus } = state.current
      if (highlight) {
        CSS.highlights.set(
          'mininote-links',
          new Highlight(
            ...[...ranges].flatMap(([i, r]) => (selected[i] && i !== focus ? [r] : [])),
          ),
        )
        const active = ranges.get(focus)
        CSS.highlights.set('mininote-term', new Highlight(...(active ? [active] : [])))
      }
      measure()
    }
    // Only follow an intentional click or keyboard stop. Moving the
    // pointer across a long list must leave the document where it was.
    function reveal(event: FocusEvent) {
      const index = (event.target as HTMLElement)?.closest<HTMLElement>('[data-term]')?.dataset.term
      if (index === undefined) return
      const rect = ranges.get(Number(index))?.getClientRects()[0]
      if (!rect) return
      const view = scroll!.getBoundingClientRect()
      if (
        list!.getBoundingClientRect().left < view.right - 4 ||
        (rect.top >= view.top + 55 && rect.bottom < view.bottom - 90)
      )
        return
      scroll!.scrollBy({
        top: rect.top - view.top - view.height * 0.4,
        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      })
    }
    repaint.current = paint
    find()
    list.addEventListener('focusin', reveal)
    const observer = new ResizeObserver(measure)
    observer.observe(editor)
    observer.observe(list)
    const observer2 = new MutationObserver(find)
    observer2.observe(editor, { subtree: true, characterData: true, childList: true })
    window.addEventListener('scroll', measure, true)
    window.addEventListener('resize', measure)
    const timer = setTimeout(measure, 330)
    return () => {
      cancelAnimationFrame(frame)
      clearTimeout(timer)
      list.removeEventListener('focusin', reveal)
      repaint.current = null
      observer.disconnect()
      observer2.disconnect()
      window.removeEventListener('resize', measure)
      window.removeEventListener('scroll', measure, true)
      if (highlight) {
        CSS.highlights.delete('mininote-links')
        CSS.highlights.delete('mininote-term')
      }
    }
  }, [terms])
  return (
    <>
      <span ref={local} hidden />
      {createPortal(
        <svg className="margin-thread" ref={svg} aria-hidden="true">
          <path ref={path} pathLength={1} strokeDasharray="1" fill="none" stroke="currentColor" />
          <circle fill="currentColor" ref={point} r={2.2} />
        </svg>,
        document.body,
      )}
    </>
  )
}
