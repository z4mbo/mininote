import { useId, type RefObject } from 'react'
import { CornerDownLeft, Search } from 'lucide-react'
import type { Note } from '../core/model'
import { title } from '../core/paths'
import { mod } from '../ui'
import { aboutNote, hasTerms, verb, type Command, type Section } from './commands'
import './commands.css'

type Props = {
  list: RefObject<HTMLDivElement | null>
  sections: Section[]
  current?: Command
  row: number
  setIndex: (index: number) => void
  choose: (i: number) => void
  query: string
  note?: Note
  vault: string
}

export function CommandResults({
  list,
  sections,
  current,
  row,
  setIndex,
  choose,
  query,
  note,
  vault,
}: Props) {
  const id = useId()
  const searching = hasTerms(query)
  // Options are numbered in reading order, straight through the headings.
  const starts = sections.map((_, i) =>
    sections.slice(0, i).reduce((sum, section) => sum + section.rows.length, 0),
  )
  return (
    <>
      <div className="sr-only" role="status">
        {searching ? (sections[0]?.label ?? 'No matching command') : ''}
      </div>
      <div
        className={'search-results command-list' + (searching ? ' searching' : '')}
        id="note-matches"
        role="listbox"
        aria-label="Commands"
        ref={list}
      >
        {sections.map((section, s) => (
          <div className="command-group" role="group" aria-labelledby={id + s} key={s}>
            <div className="command-heading" role="presentation" id={id + s}>
              {section.label}
              {section.label === 'This note' && note && <small>{title(note.path)}</small>}
            </div>
            <div className="command-rows" role="presentation">
              {section.rows.map((item, n) => {
                const i = starts[s] + n
                const Glyph = item.icon
                return (
                  <button
                    type="button"
                    key={item.target + ':' + (item.preset ?? '')}
                    className={row === i ? 'current' : ''}
                    role="option"
                    aria-selected={row === i}
                    id={'result-' + i}
                    tabIndex={-1}
                    onClick={() => choose(i)}
                    onPointerMove={(e) => {
                      // Rows scrolling under a resting mouse must not take the selection.
                      if (e.pointerType === 'mouse' && (e.movementX || e.movementY)) setIndex(i)
                    }}
                  >
                    <Glyph className="command-mark" size={17} strokeWidth={1.6} />
                    <div>
                      <strong>{item.label}</strong>
                      <small>{item.hint}</small>
                    </div>
                    {item.shortcut && <kbd>{mod + item.shortcut}</kbd>}
                    <CornerDownLeft className="command-enter" size={14} />
                  </button>
                )
              })}
            </div>
          </div>
        ))}
        {!sections.length && (
          <div className="command-group" role="group" aria-labelledby={id}>
            <div className="command-heading" role="presentation" id={id}>
              No command
            </div>
            <div className="command-rows" role="presentation">
              <button
                type="button"
                className="current"
                id="result-0"
                tabIndex={-1}
                role="option"
                aria-selected="true"
                onClick={() => choose(0)}
              >
                <Search className="command-mark" size={17} strokeWidth={1.6} />
                <div>
                  <strong>Find “{query}” in notes</strong>
                  <small>Look up this phrase in {vault} instead.</small>
                </div>
                <CornerDownLeft className="command-enter" size={14} />
              </button>
            </div>
          </div>
        )}
      </div>
      <div className="search-foot command-foot">
        <span className="command-effect">
          ↵ <b>{current ? verb(current) : 'Search'}</b>
          <i>{current && note && aboutNote(current) ? title(note.path) : vault}</i>
        </span>
        <span>↑ ↓ Navigate</span>
        <span>{mod}K Find a note</span>
        <span>Esc Close</span>
      </div>
    </>
  )
}
