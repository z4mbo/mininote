import { literal } from '../core/markdown'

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
