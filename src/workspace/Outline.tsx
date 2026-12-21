import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { ArrowDownLeft, ArrowUpRight, ChevronRight, Network, X } from 'lucide-react'
import { Ink } from '../ai/Ink'
import type { Note } from '../core/model'
import { dirname, isTex, title } from '../core/paths'
import { outlineIndex, quotation, sections, type Entry, type Section } from '../core/outline'
import { Dialog, IconButton } from '../ui'
import { Artwork } from './Covers'
import { Bookplate } from './Bookplate'
import { revealSource, revealText } from './seek'
import type { WorkspaceActions } from './types'
import './outline.css'

const readingLine = 0.18
const headingNames = '.prose :is(h1,h2,h3,h4,h5,h6)'
const instant = () =>
  matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'
type Props = {
  note: Note
  notes: Note[]
  open: WorkspaceActions['open']
  close: () => void
  wrapper: RefObject<HTMLDivElement | null>
  source: boolean
  discover: () => void
  graph: () => void
}

function Row({
  item,
  note,
  incoming,
  visit,
}: {
  item: Entry
  note: Note
  incoming: boolean
  visit: (item: Entry) => void
}) {
  const { page, link } = item
  const name = title(page.path)
  const { word, before, after } = useMemo(
    () => quotation(incoming ? page : note, link, incoming ? note.path : page.path),
    [incoming, page, note, link],
  )
  return (
    <button className="outline-ref" type="button" onClick={() => visit(item)} title={page.path}>
      <span className="outline-art">
        {page.cover ? <Artwork id={page.cover} y={page.coverY} thumb /> : <Bookplate name={name} />}
      </span>
      <span className="outline-copy">
        <strong>{name}</strong>
        {dirname(page.path) && <small>{dirname(page.path)}</small>}
        <span>
          {before}
          <mark>{word}</mark>
          {after}
        </span>
      </span>
      <ChevronRight className="outline-go" size={15} />
    </button>
  )
}

function showHeading(scroller: HTMLElement, item: Section | undefined, index: number) {
  if (!item) {
    scroller.scrollTo({ top: 0, behavior: instant() })
    return
  }
  const raw = scroller.querySelector<HTMLTextAreaElement>('textarea.source')
  if (raw) {
    raw.focus({ preventScroll: true })
    raw.setSelectionRange(item.at, item.at + item.length)
    revealSource(scroller, raw, item.at)
    return
  }
  const heading = scroller.querySelectorAll<HTMLElement>(headingNames)[index]
  if (heading) revealText(scroller, heading, readingLine)
}

function followReference(scroller: HTMLElement, entry: Entry) {
  const { page, link } = entry
  const raw = scroller.querySelector<HTMLTextAreaElement>('textarea.source')
  if (raw) {
    const from = page.text.slice(0, link.start).replace(/\r\n?/g, '\n').length
    revealSource(scroller, raw, from)
    return
  }
  const anchors = scroller.querySelectorAll<HTMLElement>('.prose [data-note], .prose a')
  for (const anchor of anchors) {
    const target = link.kind === 'wiki' ? anchor.dataset.note : anchor.getAttribute('href')
    if (target?.split('#')[0].trim() === link.value) {
      revealText(scroller, anchor)
      break
    }
  }
}

export default function Outline({
  note,
  notes,
  wrapper,
  source,
  open,
  close,
  discover,
  graph,
}: Props) {
  const [small, sheet] = useState(() => innerWidth <= 1010)
  const [inbound, tab] = useState(true)
  const [active, mark] = useState(-1)
  const [count, more] = useState(12)
  const [index] = useState(() => outlineIndex())
  const { incoming, outgoing } = useMemo(() => index(note, notes), [index, note, notes])
  const entries = inbound ? incoming : outgoing
  const headings = useMemo(() => sections(note), [note])
  const baseLevel = headings.reduce((a, b) => Math.min(a, b.level), 7)
  const list = useRef<HTMLElement>(null)
  // Multiple headings near the end can have exactly the same scroll target.
  const destination = useRef<{ index: number; reached: boolean } | null>(null)

  useLayoutEffect(() => {
    const shell = wrapper.current?.parentElement
    if (!shell) return
    const resize = () => {
      if (shell.clientWidth) sheet(shell.clientWidth <= 1010)
    }
    const observer = new ResizeObserver(resize)
    observer.observe(shell)
    resize()
    return () => observer.disconnect()
  }, [wrapper])

  useEffect(() => {
    const paper = wrapper.current
    if (!paper) return
    const raw = paper.querySelector<HTMLTextAreaElement>('textarea.source')
    if (source && raw) {
      const update = () => mark(headings.findLastIndex((row) => row.at <= raw.selectionStart))
      update()
      raw.addEventListener('selectionchange', update)
      raw.addEventListener('select', update)
      raw.addEventListener('keyup', update)
      raw.addEventListener('click', update)
      return () => {
        raw.removeEventListener('selectionchange', update)
        raw.removeEventListener('select', update)
        raw.removeEventListener('keyup', update)
        raw.removeEventListener('click', update)
      }
    }
    let frame = 0
    const positions = () => {
      const blocks = paper.querySelectorAll<HTMLElement>(headingNames)
      const selected = destination.current
      if (selected && blocks[selected.index]) {
        const position =
          blocks[selected.index].getBoundingClientRect().top -
          paper.getBoundingClientRect().top +
          paper.scrollTop
        const target = Math.max(
          0,
          Math.min(
            position - paper.clientHeight * readingLine,
            paper.scrollHeight - paper.clientHeight,
          ),
        )
        if (Math.abs(paper.scrollTop - target) < 3) {
          selected.reached = true
          mark(selected.index)
          return
        }
        if (selected.reached) destination.current = null
      }
      if (!blocks.length || paper.scrollTop < 5) {
        mark(-1)
        return
      }
      if (paper.scrollTop + paper.clientHeight >= paper.scrollHeight - 4) {
        mark(blocks.length - 1)
        return
      }
      // Headings are in document order. Only measure enough of them to
      // find the one at the top of the current reading window.
      const offset = paper.getBoundingClientRect().top + paper.clientHeight * readingLine + 2
      let low = -1,
        high = blocks.length
      while (low + 1 < high) {
        const mid = Math.floor((high + low) / 2)
        if (blocks[mid].getBoundingClientRect().top < offset) low = mid
        else high = mid
      }
      mark(low)
    }
    const update = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(positions)
    }
    const observer = new ResizeObserver(update)
    observer.observe(paper)
    paper.addEventListener('scroll', update)
    update()
    return () => {
      cancelAnimationFrame(frame)
      destination.current = null
      paper.removeEventListener('scroll', update)
      observer.disconnect()
    }
  }, [wrapper, headings, source])
  useEffect(() => {
    const nav = list.current
    const selected = nav?.querySelector<HTMLElement>('[aria-current]')
    if (!nav || !selected || nav.matches(':hover,:focus-within')) return
    const offset =
      nav.scrollTop + selected.getBoundingClientRect().top - nav.getBoundingClientRect().top
    if (offset < nav.scrollTop || offset + selected.offsetHeight > nav.clientHeight + nav.scrollTop)
      nav.scrollTop = offset - nav.clientHeight / 2
  }, [active])

  function jump(i: number) {
    if (small) close()
    destination.current = i >= 0 && !source ? { index: i, reached: false } : null
    mark(i)
    requestAnimationFrame(() => {
      if (wrapper.current) showHeading(wrapper.current, headings[i], i)
    })
  }
  function visit(item: Entry) {
    if (small) close()
    open(item.page.id)
    if (inbound)
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          if (wrapper.current) followReference(wrapper.current, item)
        }),
      )
  }
  const content = (
    <>
      <nav ref={list} className="outline-nav" aria-label="On this page">
        <button
          className="outline-top"
          aria-current={active < 0 ? 'location' : undefined}
          onClick={() => jump(-1)}
        >
          {title(note.path)}
        </button>
        {headings.map((item, i) => (
          <button
            key={i}
            onClick={() => jump(i)}
            aria-current={active === i ? 'location' : undefined}
            style={{ paddingInlineStart: 24 + Math.min(4, item.level - baseLevel) * 13 }}
          >
            {item.name}
          </button>
        ))}
        {!headings.length && (
          <p>
            {isTex(note.path)
              ? 'Your document sections appear here.'
              : 'Add headings to navigate your note.'}
          </p>
        )}
      </nav>
      <div className="outline-switch" role="group" aria-label="Link direction">
        <button
          aria-pressed={inbound}
          onClick={() => {
            tab(true)
            more(12)
          }}
        >
          <ArrowDownLeft size={14} /> Backlinks <span>{incoming.length}</span>
        </button>
        <button
          aria-pressed={!inbound}
          onClick={() => {
            tab(false)
            more(12)
          }}
        >
          <ArrowUpRight size={14} /> Links <span>{outgoing.length}</span>
        </button>
      </div>
      <div className="outline-edges" key={String(inbound)}>
        {entries.slice(0, count).map((item) => (
          <Row key={item.page.id} item={item} note={note} incoming={inbound} visit={visit} />
        ))}
        {entries.length > count && (
          <button className="outline-more" onClick={() => more(count + 24)}>
            Show more · {entries.length - count} left
          </button>
        )}
        {!entries.length && (
          <p>
            {inbound
              ? 'Link to this note from another page and the sentence will appear here.'
              : isTex(note.path)
                ? 'Wiki links are available in Markdown notes.'
                : 'Type [[ to link a note while writing.'}
          </p>
        )}
      </div>
      <div className="outline-foot">
        {!isTex(note.path) && (
          <button onClick={discover}>
            <Ink /> Find connections
          </button>
        )}
        <IconButton label="Open graph" icon={Network} size={17} onClick={graph} />
      </div>
    </>
  )
  if (small)
    return (
      <Dialog
        title="Outline"
        className={
          headings.length <= 1 && Math.max(incoming.length, outgoing.length) <= 1
            ? 'outline-sheet compact'
            : 'outline-sheet'
        }
        close={close}
      >
        <div className="outline">{content}</div>
      </Dialog>
    )
  return (
    <aside aria-label="Note outline" className="outline">
      <div className="outline-heading">
        <h2>Outline</h2>
        <IconButton icon={X} label="Close outline" onClick={close} />
      </div>
      {content}
    </aside>
  )
}
