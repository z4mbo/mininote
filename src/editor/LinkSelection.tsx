import { useEffect, useState, useRef } from 'react'
import { CornerDownLeft, FileText, Plus, Search } from 'lucide-react'
import type { Node } from '@tiptap/pm/model'
import type { Editor } from '@tiptap/core'
import type { Note } from '../core/model'
import { linkIndex, wikiPath } from '../core/links'
import { cleanTitle, dirname, keyForPath, title } from '../core/paths'
import { Dialog } from '../ui'
import { Artwork } from '../workspace/Covers'
import './link-selection.css'

export function labelLink(path: string, label: string) {
  const alias = label && label !== path && !/[\[\]\n\r]/.test(label) ? '|' + label : ''
  return '[[' + path + alias + ']]'
}

export function linkChoice(notes: Note[], note: Note, source?: Note, alias?: string) {
  const path = wikiPath(note.path)
  if (!source) return '[[' + path + ']]'
  const value = linkIndex(notes)(path, source.path)?.id === note.id ? path : '/' + path
  return labelLink(value, alias ?? title(note.path))
}

export type MarkedText = { from: number; to: number; value: string; doc: Node }
export function LinkSelection({
  editor,
  source,
  notes,
  range,
  close,
}: {
  editor: Editor
  source: Note
  notes: Note[]
  range: MarkedText
  close: () => void
}) {
  const phrase = range.value.trim()
  const [query, search] = useState(phrase.slice(0, 132))
  const [row, cursor] = useState(0)
  const list = useRef<HTMLDivElement>(null)
  const [error, warn] = useState('')
  const q = keyForPath(query.trim())
  const name = cleanTitle(query.trim() || phrase)
  const options = notes
    .filter((n) => !n.trashed && n.id !== source.id && keyForPath(n.path).includes(q))
    .sort(
      (a, b) =>
        Number(keyForPath(title(b.path)) === q) - Number(keyForPath(title(a.path)) === q) ||
        Number(keyForPath(title(b.path)).startsWith(q)) -
          Number(keyForPath(title(a.path)).startsWith(q)) ||
        b.modified - a.modified,
    )
    .slice(0, 24)
  const exact = options.some((n) => keyForPath(title(n.path)) === keyForPath(name))
  const entries: (Note | undefined)[] = [...options]
  if (!exact && q && !linkIndex(notes)(wikiPath(name), source.path)) entries.push(undefined)
  const selected = entries[row] ?? (row >= entries.length ? entries[0] : undefined)
  const current = Math.max(0, entries.indexOf(selected))
  useEffect(() => {
    list.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' })
  }, [current, query])
  function choose(note?: Note) {
    if (editor.isDestroyed || editor.state.doc !== range.doc) {
      warn('The passage changed. Select it again to add a link.')
      return
    }
    const link = note ? linkChoice(notes, note, source, phrase) : labelLink(wikiPath(name), phrase)
    const value = range.value.replace(phrase, () => link)
    const { from, to } = range
    const marks = editor.state.doc.resolve(from).marksAcross(editor.state.doc.resolve(to))
    const tr = editor.state.tr.replaceWith(from, to, editor.schema.text(value, marks))
    editor.view.dispatch(tr)
    close()
  }
  return (
    <Dialog title="Link to a note" close={close} className="link-selection">
      <p>“{phrase}”</p>
      <div className="link-filter">
        <Search size={16} />
        <input
          data-focus
          autoComplete="off"
          maxLength={132}
          aria-label="Choose a linked note"
          role="combobox"
          aria-controls="link-results"
          aria-expanded="true"
          aria-activedescendant={entries.length ? 'target-' + current : undefined}
          placeholder="Find a note or type a new title"
          value={query}
          onFocus={(e) => e.target.select()}
          onChange={(e) => {
            search(e.target.value)
            cursor(0)
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing || !entries.length) return
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault()
              cursor((current + (e.key === 'ArrowDown' ? 1 : -1) + entries.length) % entries.length)
            }
            if (e.key === 'Enter') {
              e.preventDefault()
              choose(selected)
            }
          }}
        />
      </div>
      <div ref={list} id="link-results" role="listbox" aria-label="Note choices">
        {entries.map((note, i) => (
          <button
            id={'target-' + i}
            type="button"
            role="option"
            key={note?.id ?? 'new'}
            aria-selected={current === i}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => choose(note)}
          >
            <span>
              {note?.cover ? (
                <Artwork id={note.cover} thumb y={note.coverY} />
              ) : note ? (
                <FileText size={17} />
              ) : (
                <Plus size={18} />
              )}
            </span>
            <span>
              <strong>{note ? title(note.path) : name}</strong>
              <small>
                {note
                  ? dirname(note.path) || 'Vault root'
                  : 'New link · create the note when opened'}
              </small>
            </span>
            {current === i && <CornerDownLeft size={15} />}
          </button>
        ))}
        {!entries.length && <p>Type a title to link another page.</p>}
      </div>
      {error && <p role="alert">{error}</p>}
    </Dialog>
  )
}
