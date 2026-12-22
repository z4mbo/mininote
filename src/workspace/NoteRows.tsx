import { useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import type { Note } from '../core/model'

type Props = {
  files: Note[]
  selected?: string
  render: (note: Note) => ReactNode
}

const extra = 14
const initial = 48
// A row is the button itself, or a line that holds it beside its star.
const button = (row?: Element) =>
  (row?.matches('.note-row') ? row : row?.querySelector('.note-row')) as HTMLElement | null

// A small list is cheaper to render in full. For a large flat folder the
// sidebar is the scroll container and each row has the same measured height.
// shortcut: a window under 420px high scrolls the whole index and renders every
// row, follow that outer scroller if large folders feel slow there.
export function NoteRows(props: Props) {
  return props.files.length > 150 ? <Windowed {...props} /> : <>{props.files.map(props.render)}</>
}
function Windowed({ files, selected, render }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const [window, setWindow] = useState({ start: 0, end: initial, height: 35 })
  const pending = useRef<number | null>(null)
  const ready = useRef(false)
  const length = files.length

  useLayoutEffect(() => {
    const list = box.current!
    const scroller = list.closest<HTMLElement>('.side-nav')!
    const content = list.closest<HTMLElement>('.index-content')!
    const sample = list.querySelector<HTMLElement>('.note-row')
    if (!sample) return
    // Use layout offsets. A bounding rectangle includes the animated scale
    // of the drawer and drifts by hundreds of rows in a large folder.
    function top() {
      let value = 0
      for (
        let node: HTMLElement | null = list;
        node && node !== scroller;
        node = node.offsetParent as HTMLElement | null
      )
        value += node.offsetTop
      return value
    }
    function measure() {
      const height = list.querySelector<HTMLElement>('.note-row')?.offsetHeight
      if (!height) return
      const before = scroller.scrollTop - top()
      const first = Math.max(0, Math.floor(before / height))
      const size = Math.max(initial, Math.ceil(scroller.clientHeight / height) + 2 * extra)
      const start = Math.min(Math.max(0, first - extra), Math.max(0, length - size))
      const end = Math.min(length, start + size)
      setWindow((prev) =>
        prev.start === start && prev.end === end && height === prev.height
          ? prev
          : { start, end, height },
      )
    }
    const selectedIndex = selected ? files.findIndex((n) => n.id === selected) : -1
    if (!ready.current && selectedIndex >= 0) {
      // Make sure scrollTop isn't clamped to just the first batch of rows.
      list.style.height = length * sample.offsetHeight + 'px'
      scroller.scrollTop = top() + selectedIndex * sample.offsetHeight - scroller.clientHeight / 2
    }
    ready.current = true
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(scroller)
    observer.observe(content)
    scroller.addEventListener('scroll', measure, { passive: true })
    return () => {
      observer.disconnect()
      scroller.removeEventListener('scroll', measure)
    }
  }, [files, length, selected])

  useLayoutEffect(() => {
    if (pending.current == null) return
    const target = button(box.current?.children[pending.current - window.start])
    if (!target) return
    const scroller = target.closest<HTMLElement>('.side-nav')!
    let position = pending.current * window.height
    for (
      let node: HTMLElement | null = box.current;
      node && node !== scroller;
      node = node.offsetParent as HTMLElement | null
    )
      position += node.offsetTop
    pending.current = null
    scroller.scrollTop = position - (scroller.clientHeight - target.offsetHeight) / 2
    target.focus({ preventScroll: true })
  }, [window])

  function navigate(e: KeyboardEvent<HTMLDivElement>) {
    if (e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return
    const row = Array.from(e.currentTarget.children).findIndex((c) =>
      c.contains(e.target as Element),
    )
    if (row < 0) return
    const delta =
      e.key === 'ArrowDown'
        ? 1
        : e.key === 'ArrowUp'
          ? -1
          : e.key === 'PageUp'
            ? -10
            : e.key === 'PageDown'
              ? 10
              : 0
    const index = e.key === 'End' ? length - 1 : e.key === 'Home' ? 0 : window.start + row + delta
    if (index < 0 || index >= length || index === row + window.start) return
    e.preventDefault()
    e.stopPropagation()
    if (index >= window.start && index < window.end && delta) {
      const target = button(e.currentTarget.children[index - window.start])
      target?.focus({ preventScroll: true })
      target?.scrollIntoView({ block: 'nearest', behavior: 'instant' })
      return
    }
    pending.current = index
    const start = Math.min(length - initial, Math.max(0, index - extra))
    setWindow({ ...window, start, end: start + initial })
  }
  return (
    <div
      ref={box}
      onKeyDown={navigate}
      className="windowed-notes"
      style={{ height: window.height * length, paddingTop: window.start * window.height }}
    >
      {files.slice(window.start, window.end).map(render)}
    </div>
  )
}
