import { useState, useEffect, useRef } from 'react'
import { CornerDownLeft, Search as Lens, Plus, X } from 'lucide-react'
import { Dialog, IconButton } from '../ui'
import { searchNotes } from '../core/model'
import { dirname, title } from '../core/paths'
import { NoteIcon } from './Sidebar'
import type { WorkspaceActions } from './types'

export function Search({ book, open, show, safe }: WorkspaceActions) {
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const list = useRef<HTMLDivElement>(null)
  const results = searchNotes(book.state().notes, query).slice(0, 60)
  useEffect(() => {
    list.current?.children[index]?.scrollIntoView({ block: 'nearest' })
  }, [index])
  function choose(position: number) {
    const result = results[position]
    if (result) open(result.note.id)
    else safe(() => open(book.create('', query)))
  }
  return (
    <Dialog title="Find a note" close={() => show(null)} className="search-dialog">
      <div className="search-line">
        <Lens size={19} />
        <input
          aria-label="Search notes"
          data-focus
          placeholder="Search notes and contents…"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setIndex(0)
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              setIndex(
                (index + (e.key === 'ArrowDown' ? 1 : -1) + results.length + 1) %
                  (results.length + 1),
              )
              e.preventDefault()
            }
            if (e.key === 'Enter') {
              e.preventDefault()
              choose(index)
            }
          }}
        />
        <IconButton icon={X} label="Close search" onClick={() => show(null)} />
      </div>
      <div className="menu-heading">
        {query
          ? results.length
            ? results.length === 60
              ? 'Top 60 matches'
              : results.length + ' result' + (results.length === 1 ? '' : 's')
            : 'No notes found'
          : 'Recently edited'}
      </div>
      <div className="search-results" ref={list}>
        {results.map(({ note, excerpt }, i) => (
          <button
            key={note.id}
            className={index === i ? 'current' : ''}
            onClick={() => choose(i)}
            onPointerMove={() => setIndex(i)}
          >
            <NoteIcon n={note} size={17} />
            <div>
              <strong>{title(note.path)}</strong>
              <small>{query ? excerpt : dirname(note.path) || book.state().vault.name}</small>
            </div>
            {i === index && <CornerDownLeft size={14} />}
          </button>
        ))}
        <button
          className={index === results.length ? 'current' : ''}
          onClick={() => choose(results.length)}
          onPointerMove={() => setIndex(results.length)}
        >
          <Plus size={17} />
          <div>Create {query.trim() ? '“' + query.trim() + '”' : 'a note'}</div>
        </button>
      </div>
      <div className="search-foot">
        <span>↑ ↓ Navigate</span>
        <span>↵ Open</span>
        <span>Esc Close</span>
      </div>
    </Dialog>
  )
}
