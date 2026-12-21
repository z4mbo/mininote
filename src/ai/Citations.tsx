import { useEffect, useRef, useState, type ReactNode } from 'react'
import { BookOpen, ChevronDown } from 'lucide-react'
import { title } from '../core/paths'
import { Dialog } from '../ui'
import { readingWindow, type Evidence } from './evidence'

function SourceReader({ item, close }: { item: Evidence; close: () => void }) {
  const spot = useRef<HTMLElement>(null)
  const { before, fragment, after } = readingWindow(item)
  useEffect(() => {
    const id = requestAnimationFrame(() =>
      spot.current?.scrollIntoView({ block: 'center', behavior: 'instant' }),
    )
    return () => cancelAnimationFrame(id)
  }, [])
  return (
    <Dialog title={title(item.note.path)} close={close} className="source-window">
      <div className="window-path">{item.note.path}</div>
      <div className="window-body">
        {before}
        <mark ref={spot}>{fragment}</mark>
        {after}
      </div>
      <button className="button quiet" onClick={close}>
        Back to review
      </button>
    </Dialog>
  )
}

export function Citations({ draft, sources }: { draft: string; sources: Evidence[] }) {
  const [active, focus] = useState<number>()
  const [reader, inspect] = useState<Evidence>()
  const rows = useRef<Array<HTMLDivElement | null>>([])
  function read(i: number) {
    focus(i)
    requestAnimationFrame(() =>
      rows.current[i]?.scrollIntoView({
        block: 'nearest',
        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      }),
    )
  }
  const numbers = new Set<number>()
  let missing = false
  function marked(s: string) {
    const parts = s.split(/(?<!\[)(\[\d{1,2}\])(?![\](])/g)
    const result: ReactNode[] = []
    for (let i = 0; i < parts.length; i += 2) {
      const value = parts[i],
        marker = parts[i + 1]
      if (!marker) {
        result.push(value)
        continue
      }
      const n = Number(marker.slice(1, -1)) - 1
      if (!sources[n]) {
        missing = true
        result.push(value + marker)
        continue
      }
      numbers.add(n)
      const name = title(sources[n].note.path)
      const tail = value.match(/(\S+)[ \t]*$/)
      result.push(tail ? value.slice(0, tail.index) : value)
      result.push(
        <span className="source-tail" key={i}>
          {tail?.[1]}
          <button
            className="source-marker"
            aria-label={'Read source ' + (n + 1) + ' · ' + name}
            title={name}
            onClick={() => read(n)}
          >
            {n + 1}
          </button>
        </span>,
      )
    }
    return result
  }
  return (
    <>
      <div className="cited-text">
        {draft
          .split(/\n\s*\n/)
          .map((text, i) =>
            text.startsWith('> ') ? (
              <blockquote key={i}>{marked(text.slice(2))}</blockquote>
            ) : (
              <p key={i}>{marked(text)}</p>
            ),
          )}
      </div>
      {(!numbers.size || missing) && (
        <p role="status">
          {missing ? 'A citation has no matching source.' : 'No inline citations.'} Compare the
          reply with the selected passages.
        </p>
      )}
      <div className="source-evidence">
        <span>Sources · saved as links</span>
        {sources.map((item, i) => (
          <div
            ref={(el) => {
              rows.current[i] = el
            }}
            className="answer-source"
            key={item.note.id}
          >
            <button
              aria-expanded={active === i}
              onClick={() => (active === i ? focus(undefined) : read(i))}
            >
              <span>{i + 1}</span>
              <strong>{title(item.note.path)}</strong>
              <ChevronDown size={14} />
            </button>
            {active === i && (
              <div>
                <p>{item.excerpt}</p>
                <button onClick={() => inspect(item)}>
                  <BookOpen size={15} />
                  Read in context
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
      {reader && <SourceReader item={reader} close={() => inspect(undefined)} />}
    </>
  )
}
