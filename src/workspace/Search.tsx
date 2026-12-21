import { useState, useEffect, useMemo, useRef, type ReactNode } from 'react'
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  CornerDownLeft,
  FilePlus2,
  ListFilter,
  Search as Lens,
  X,
} from 'lucide-react'
import { Dialog, IconButton, mod } from '../ui'
import { parseQuery, searchNotes, tagsOf } from '../core/search'
import { dirname, isTex, title, keyForPath } from '../core/paths'
import { foldersFor } from '../core/templates'
import { literal } from '../core/markdown'
import type { Note } from '../core/model'
import { NoteIcon } from './Sidebar'
import { Artwork } from './Covers'
import type { WorkspaceActions } from './types'
import './search.css'

function emphasize(text: string, match: RegExp | null): ReactNode {
  if (!match) return text
  return text.split(match).map((part, i) => (i % 2 === 1 ? <mark key={i}>{part}</mark> : part))
}
const filterItems = [
  ['Starred', 'is:favorite'],
  ['Edited today', 'is:today'],
  ['Open tasks', 'has:todo'],
  ['LaTeX', 'ext:tex'],
]
const dateFormat = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
})
function Preview({
  note,
  match,
  folder,
  go,
}: {
  note: Note
  match: RegExp | null
  folder: string
  go: () => void
}) {
  const clean = note.text
    .replace(/^\uFEFF?---\r?\n[\s\S]*?\r?\n(?:---|\.\.\.)(?:\r?\n|$)/, '')
    .trim()
  const first = match ? clean.match(match) : null
  const at = first && !first[0].startsWith('#') ? (first.index ?? -1) : -1
  const from = at > 280 ? Math.max(at - 120, clean.lastIndexOf('\n', at) + 1) : 0
  const text = clean
    .slice(from, from + 700)
    .replace(/\[\[([^\[\]\n|]+)(?:\|([^\]\n]+))?\]\]/g, (_, name, alias) => alias || name)
  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 12)
  return (
    <article className={'peek-note' + (note.cover ? ' with-art' : '')}>
      {note.cover && (
        <div className="peek-art">
          <Artwork id={note.cover} y={note.coverY} />
        </div>
      )}
      <div className="peek-meta">
        <span>{folder}</span>
        <time dateTime={new Date(note.modified).toISOString()}>
          {dateFormat.format(note.modified)}
        </time>
      </div>
      <h3>{emphasize(title(note.path), match)}</h3>
      <div className="peek-excerpt">
        {!lines.length && <p className="peek-blank">Blank page</p>}
        {isTex(note.path) ? (
          <pre>{emphasize(text, match)}</pre>
        ) : (
          lines.map((line, i) => {
            const heading = /^#{1,6}\s+/.test(line)
            const task = /^[-*+] \[([xX ])\] /.exec(line)
            const plain = line.replace(/^(?:#{1,6}\s+|[-*+] \[.\] |>\s?)/, '').replace(/\*\*/g, '')
            return (
              <p key={i} className={heading ? 'peek-heading' : task ? 'peek-task' : ''}>
                {task && (
                  <span className={task[1] === ' ' ? '' : 'done'}>
                    {task[1] !== ' ' && <Check size={10} />}
                  </span>
                )}
                {i === 0 && from > 0 && '… '}
                {emphasize(plain, match)}
              </p>
            )
          })
        )}
      </div>
      <button className="peek-open" onClick={go}>
        Open note
        <ArrowUpRight size={14} />
      </button>
    </article>
  )
}

export function Search({ book, open, show, create }: WorkspaceActions) {
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const [filters, setFilters] = useState(false)
  const list = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const { notes, vault } = book.state()
  const terms = useMemo(() => parseQuery(query), [query])
  const match = useMemo(() => {
    const words = [...terms.words, ...terms.tags.map((t) => '#' + t)].sort(
      (a, b) => b.length - a.length,
    )
    return words.length ? new RegExp('(' + words.map(literal).join('|') + ')', 'iu') : null
  }, [terms])
  const found = useMemo(() => searchNotes(notes, terms, 61), [notes, terms])
  const results = found.slice(0, 60)
  const current = Math.min(index, results.length)
  const folders = useMemo(
    () => (filters || terms.folders.length ? foldersFor(vault, notes) : []),
    [notes, vault, filters, terms.folders.length],
  )
  const tags = useMemo(
    () => (filters ? [...new Set(notes.filter((n) => !n.trashed).flatMap(tagsOf))].sort() : []),
    [filters, notes],
  )
  const tokens: string[] = query.trim().match(/(?:[^\s"]+|"[^"]*"?)+/g) ?? []
  const proposed = tokens
    .filter((t) => parseQuery(t).words.length)
    .map((t) => t.replaceAll('"', ''))
    .join(' ')
    .slice(0, 132)
  const destination = folders.find((f) => keyForPath(f) === terms.folders[0])
  const canCreate = !!proposed || !query.trim() || !!terms.folders.length || !results.length
  const count = results.length + Number(canCreate)
  const row = Math.max(0, Math.min(count - 1, current))
  const selected = results[row]?.note
  useEffect(() => {
    list.current?.children[row]?.scrollIntoView({ block: 'nearest', behavior: 'instant' })
  }, [row, query])
  function choose(i: number) {
    const result = results[i]
    if (result) open(result.note.id, result.bodyMatch ? terms.words : [])
    else create(destination, proposed)
  }
  function change(text: string) {
    setIndex(0)
    setQuery(text)
    if (list.current) list.current.scrollTop = 0
  }
  function add(text: string) {
    if (text.startsWith('in:') && !tokens.includes(text)) {
      const existing = tokens.findIndex((t) => t.toLowerCase().startsWith('in:'))
      if (existing >= 0) tokens.splice(existing, 1)
    }
    const from = tokens.indexOf(text)
    if (from >= 0) tokens.splice(from, 1)
    else tokens.push(text)
    change(tokens.join(' ') + (tokens.length ? ' ' : ''))
    input.current?.focus()
  }
  const header = !query.trim()
    ? 'Recently edited'
    : found.length > 60
      ? 'Top 60 matches'
      : results.length
        ? results.length + ' result' + (results.length === 1 ? '' : 's')
        : 'No notes found'
  return (
    <Dialog title="Find a note" close={() => show(null)} className="search-dialog">
      <div className="search-line">
        <Lens size={19} />
        <input
          aria-label="Search notes"
          data-focus
          ref={input}
          placeholder="Find a note, phrase or #tag…"
          maxLength={512}
          value={query}
          autoComplete="off"
          spellCheck={false}
          role="combobox"
          aria-controls="note-matches"
          aria-expanded="true"
          aria-autocomplete="list"
          aria-activedescendant={'result-' + row}
          onChange={(e) => change(e.target.value)}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              setIndex((row + (e.key === 'ArrowDown' ? 1 : -1) + count) % count)
              e.preventDefault()
            } else if (e.key === 'Enter') {
              choose(e.ctrlKey || e.metaKey ? results.length : row)
              e.preventDefault()
            } else if (e.key === 'Escape' && filters) {
              e.preventDefault()
              setFilters(false)
            }
          }}
        />
        {query && (
          <button
            className="clear-query"
            aria-label="Clear search"
            onClick={() => {
              change('')
              input.current?.focus()
            }}
          >
            Clear
          </button>
        )}
        <IconButton
          icon={ListFilter}
          size={18}
          label="Search filters"
          aria-expanded={filters}
          active={filters}
          onClick={() => setFilters(!filters)}
        />
        <IconButton icon={X} label="Close search" onClick={() => show(null)} />
      </div>
      {filters && (
        <div className="finder-filters">
          {filterItems.map(([label, term]) => (
            <button
              type="button"
              key={term}
              aria-pressed={tokens.includes(term)}
              onClick={() => add(term)}
            >
              {label}
            </button>
          ))}
          {folders.length > 1 && (
            <label>
              Folder
              <ChevronDown size={11} />
              <select
                aria-label="Filter by folder"
                value=""
                onChange={(e) => {
                  const f = e.target.value
                  if (f) add('in:' + (f.includes(' ') ? '"' + f + '"' : f))
                }}
              >
                <option value="" disabled>
                  Choose a folder
                </option>
                {folders.map((f) => (
                  <option key={f} value={f || '/'}>
                    {f || 'Vault root'}
                  </option>
                ))}
              </select>
            </label>
          )}
          {!!tags.length && (
            <label>
              Tag
              <ChevronDown size={11} />
              <select
                aria-label="Filter by tag"
                value=""
                onChange={(e) => {
                  if (e.target.value) add('#' + e.target.value)
                }}
              >
                <option value="" disabled>
                  Choose a tag
                </option>
                {tags.map((t) => (
                  <option key={t} value={t}>
                    #{t}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      )}
      <div className={'find-columns' + (selected ? ' has-page' : '')}>
        <div className="find-list">
          <div className="find-count" role="status">
            {header}
          </div>
          <div
            className="search-results"
            role="listbox"
            aria-label="Matching notes"
            ref={list}
            id="note-matches"
          >
            {results.map(({ note, excerpt, bodyMatch }, i) => (
              <button
                type="button"
                id={'result-' + i}
                key={note.id}
                className={row === i ? 'current' : ''}
                aria-selected={row === i}
                role="option"
                onClick={() => choose(i)}
                tabIndex={-1}
                onPointerMove={(e) => {
                  if (e.pointerType === 'mouse' && (e.movementX || e.movementY)) setIndex(i)
                }}
              >
                <NoteIcon n={note} />
                <div>
                  <strong>{emphasize(title(note.path), match)}</strong>
                  <small>
                    {bodyMatch
                      ? emphasize(excerpt, match)
                      : terms.tags.length
                        ? emphasize(
                            tagsOf(note)
                              .map((t) => '#' + t)
                              .join(' '),
                            match,
                          )
                        : dirname(note.path) || vault.name}
                  </small>
                </div>
                {i === row && <CornerDownLeft size={14} />}
              </button>
            ))}
            {canCreate && (
              <button
                type="button"
                className={'new-result' + (row === results.length ? ' current' : '')}
                aria-selected={row === results.length}
                id={'result-' + results.length}
                role="option"
                onClick={() => choose(results.length)}
                tabIndex={-1}
                onPointerMove={(e) => {
                  if (e.pointerType === 'mouse' && (e.movementX || e.movementY))
                    setIndex(results.length)
                }}
              >
                <FilePlus2 size={17} />
                <div>Create {proposed ? '“' + proposed + '”' : 'a note'}</div>
                {row === results.length && <CornerDownLeft size={14} />}
              </button>
            )}
          </div>
        </div>
        {selected ? (
          <Preview
            key={selected.id}
            note={selected}
            match={match}
            folder={dirname(selected.path) || vault.name}
            go={() => choose(row)}
          />
        ) : (
          <article className="peek-empty">
            <FilePlus2 size={22} />
            <h3>{proposed || 'New note'}</h3>
            <p>Choose a template and where to save it.</p>
            <button className="peek-open" onClick={() => create(destination, proposed)}>
              New note
              <ArrowUpRight size={14} />
            </button>
          </article>
        )}
      </div>
      <div className="search-foot">
        <span>↑ ↓ Navigate</span>
        <span>↵ Open</span>
        <span>{mod}↵ New note</span>
        <span>Esc Close</span>
      </div>
    </Dialog>
  )
}
