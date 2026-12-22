import { literal } from '../core/markdown'
import type { Note } from '../core/model'
import { sections } from '../core/outline'

const marker = 'mininote-search'
let cleanup: (() => void) | undefined
export function clearMatch() {
  cleanup?.()
}

// Search is a temporary view onto the text, never an editor transaction.
// Do not change the user's text selection or insert spans in their note.
export function seek(scroller: HTMLElement, terms: string[]) {
  clearMatch()
  if (!terms.length) return
  const phrase = new RegExp(terms.map(literal).join('|'), 'iu')
  const source = scroller.querySelector<HTMLTextAreaElement>('textarea.source')
  if (source) {
    const found = source.value.match(phrase)
    if (!found || found.index == null) return
    revealSource(scroller, source, found.index)
    return
  }
  const prose = scroller.querySelector('.prose')
  if (!prose) return
  const walk = document.createTreeWalker(prose, NodeFilter.SHOW_TEXT)
  let node: Node | null
  while ((node = walk.nextNode())) {
    if (node.parentElement?.closest('[aria-hidden=true],.katex,button')) continue
    const found = (node.textContent ?? '').match(phrase)
    if (!found || found.index == null) continue
    const range = document.createRange()
    range.setStart(node, found.index)
    range.setEnd(node, found.index + found[0].length)
    const rect = range.getBoundingClientRect()
    if (!rect.width) continue
    center(scroller, rect.top)
    flash(range)
    return
  }
}
// Compare visible text only. If a sentence occurs twice the heading is a
// better destination than a guess. Each block retains its real DOM offsets.
function unique(text: string, quote: string) {
  const pos = text.indexOf(quote)
  return pos >= 0 && pos === text.lastIndexOf(quote) ? pos : -1
}

// `first` accepts a phrase that appears again further down the page.
export function findQuote(scroller: Element, quote: string, first = false) {
  const prose = scroller.querySelector('.prose')
  if (!prose) return
  const walk = document.createTreeWalker(prose, NodeFilter.SHOW_TEXT)
  const parts: { start: number; node: Text }[] = []
  let node: Node | null
  let row: Element | null = null
  let text = ''
  while ((node = walk.nextNode())) {
    const parent = node.parentElement
    if (
      !parent ||
      !node.textContent ||
      parent.closest('[aria-hidden=true],.katex,button,label,.wiki-delimiter,.wiki-punctuation')
    )
      continue
    const block = parent.closest('p,h1,h2,h3,h4,h5,h6,pre,td,th,li')
    if (row !== block && text) text += '\n'
    row = block
    parts.push({ start: text.length, node: node as Text })
    text += node.textContent
  }
  const key = quote.replace(/\n+/g, '\n')
  const index = first ? text.indexOf(key) : unique(text, key)
  if (index < 0) return
  const head = parts.findLast((p) => p.start <= index)
  const tail = parts.findLast((p) => p.start < index + key.length)
  if (!head || !tail || index + key.length - tail.start > tail.node.length) return
  const range = document.createRange()
  range.setStart(head.node, index - head.start)
  range.setEnd(tail.node, index + key.length - tail.start)
  return range
}

export function revealQuote(scroller: HTMLElement, quote: string, first = false) {
  clearMatch()
  const source = scroller.querySelector<HTMLTextAreaElement>('textarea.source')
  if (source) {
    const index = unique(source.value, quote)
    if (index < 0) return false
    revealSource(scroller, source, index)
    return true
  }
  const range = findQuote(scroller, quote, first)
  const rect = range?.getBoundingClientRect()
  if (!range || !rect?.width) return false
  center(scroller, rect.top, first ? undefined : 0.3)
  flash(range)
  return true
}

export function revealSection(scroller: HTMLElement, heading: string, note: Note) {
  const key = heading.toLowerCase()
  const source = scroller.querySelector<HTMLTextAreaElement>('textarea.source')
  if (source) {
    const row = sections(note).find((h) => h.name.toLowerCase() === key)
    if (row) revealSource(scroller, source, row.at)
    return
  }
  const headings = Array.from(
    scroller.querySelectorAll<HTMLElement>('.prose :is(h1,h2,h3,h4,h5,h6)'),
  )
  const hit = headings.find((h) => h.textContent.trim().toLowerCase() === key)
  if (hit) revealText(scroller, hit, 0.18)
}

function flash(range: Range) {
  if ('highlights' in CSS && typeof Highlight !== 'undefined') {
    CSS.highlights.set(marker, new Highlight(range))
    const timer = window.setTimeout(clearMatch, 2600)
    cleanup = () => {
      clearTimeout(timer)
      CSS.highlights.delete(marker)
      cleanup = undefined
    }
  }
}
export function revealSource(scroller: HTMLElement, source: HTMLTextAreaElement, index: number) {
  const style = getComputedStyle(source)
  const mirror = document.createElement('div')
  // Source text wraps to the textarea width, even on a narrow phone.
  Object.assign(mirror.style, {
    position: 'fixed',
    visibility: 'hidden',
    left: '0',
    top: '0',
    whiteSpace: 'pre-wrap',
    overflowWrap: 'anywhere',
    font: style.font,
    lineHeight: style.lineHeight,
    letterSpacing: style.letterSpacing,
    padding: style.padding,
    width: source.clientWidth + 'px',
  })
  mirror.textContent = source.value.slice(0, index) + '\u200B'
  document.body.appendChild(mirror)
  const y = source.getBoundingClientRect().top + mirror.offsetHeight
  mirror.remove()
  center(scroller, y)
}
export function revealText(scroller: HTMLElement, element: HTMLElement, align?: number) {
  clearMatch()
  const range = document.createRange()
  range.selectNodeContents(element)
  center(scroller, element.getBoundingClientRect().top, align)
  flash(range)
}
function center(scroller: HTMLElement, clientY: number, align?: number) {
  const y = clientY - scroller.getBoundingClientRect().top
  if (align === undefined && y > 50 && y < scroller.clientHeight - 120) return
  scroller.scrollTo({
    top: scroller.scrollTop + y - scroller.clientHeight * (align ?? 0.42),
    behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
  })
}
