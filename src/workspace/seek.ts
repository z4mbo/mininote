import { literal, wordPattern } from '../core/markdown'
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
// If a sentence occurs twice the heading is a better destination than a guess.
// `first` accepts whole words that appear again further down the page, and
// prefers a line that says nothing else.
const between = '\u2029'
function search(text: string, pattern: RegExp, first: boolean) {
  const hits = [...text.matchAll(pattern)]
  const whole = (m: RegExpExecArray) =>
    [text[m.index - 1], text[m.index + m[0].length]].every((c) => !c || /[\n\u2029]/.test(c))
  return first ? (hits.find(whole) ?? hits[0]) : hits.length === 1 ? hits[0] : undefined
}
// Spaces may be a wrapped line. Only a quotation with lines spans two blocks.
function phrase(quote: string, first: boolean) {
  const words = first ? wordPattern(quote).source : literal(quote)
  const spaces = (gap: string) => (gap.includes('\n') ? '\\s+' : '[^\\S' + between + ']+')
  return new RegExp(words.replace(/\s+/g, spaces), 'gu')
}
// Source text keeps its marks and link targets between the words.
function findSource(text: string, quote: string, first: boolean) {
  const exact = search(text, phrase(quote, first), first)
  const words = quote.match(/[\p{L}\p{N}]+/gu)
  if (exact || !words) return exact?.index
  const hidden = String.raw`\[\[[^\]\n]*[/|]|\]\([^)\n]*\)`
  const gap = `(?:${hidden}|(?!${hidden})[^\\p{L}\\p{N}])*`
  const edge = ['(?<![\\p{L}\\p{N}])', '(?![\\p{L}\\p{N}])']
  return search(text, new RegExp(edge.join(words.join(gap)), 'gu'), first)?.index
}

// Compare visible text only. Each block retains its real DOM offsets.
export function findQuote(scroller: Element, quote: string, first = false) {
  const prose = scroller.querySelector('.prose')
  if (!prose) return
  const walk = document.createTreeWalker(prose, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT)
  const parts: { start: number; node: Text; from: number }[] = []
  let node: Node | null
  let row: Element | null = null
  let text = ''
  while ((node = walk.nextNode())) {
    if (node.nodeName === 'BR') text += '\n'
    if (node.nodeType !== Node.TEXT_NODE) continue
    const parent = node.parentElement
    if (
      !parent ||
      !node.textContent ||
      parent.closest('[aria-hidden=true],.katex,button,label,.wiki-delimiter,.wiki-punctuation')
    )
      continue
    const block = parent.closest('p,h1,h2,h3,h4,h5,h6,pre,td,th,li')
    if (row !== block && text) text += between
    row = block
    // An unnamed link shows its folders too. A quotation leaves them out.
    const from =
      parent.closest('.wiki-link') && !quote.includes('/')
        ? node.textContent.lastIndexOf('/') + 1
        : 0
    parts.push({ start: text.length, node: node as Text, from })
    text += node.textContent.slice(from)
  }
  const hit = search(text, phrase(quote, first), first)
  if (!hit) return
  const end = hit.index + hit[0].length
  const head = parts.findLast((p) => p.start <= hit.index)
  const tail = parts.findLast((p) => p.start < end)
  if (!head || !tail) return
  const range = document.createRange()
  range.setStart(head.node, hit.index - head.start + head.from)
  range.setEnd(tail.node, end - tail.start + tail.from)
  return range
}

export function revealQuote(scroller: HTMLElement, quote: string, first = false) {
  clearMatch()
  const source = scroller.querySelector<HTMLTextAreaElement>('textarea.source')
  if (source) {
    const index = findSource(source.value, quote, first)
    if (index === undefined) return false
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
