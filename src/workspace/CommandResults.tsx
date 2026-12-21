import { Fragment, type RefObject } from 'react'
import { ArrowRight, ChevronRight, Search } from 'lucide-react'
import { Ink } from '../ai/Ink'
import type { Note } from '../core/model'
import { title } from '../core/paths'
import { mod } from '../ui'
import { Artwork } from './Covers'
import { Bookplate } from './Bookplate'
import type { Command } from './commands'
import './commands.css'

function stampPath() {
  const holes = (n: number, step: string) => Array.from({ length: n }, () => step).join('')
  return (
    'M0 0' +
    holes(14, 'h2a2 2 0 0 0 4 0h2') +
    holes(17, 'v2a2 2 0 0 0 0 4v2') +
    holes(14, 'h-2a2 2 0 0 0 -4 0h-2') +
    holes(17, 'v-2a2 2 0 0 0 0 -4v-2') +
    'Z'
  )
}
const cut = 'path("' + stampPath() + '")'
const art: Record<Command['group'], string> = {
  'Ask AI': 'kyoto',
  Write: 'ink',
  Template: 'train',
  Study: 'summit',
  Connect: 'great-wave',
  Library: 'lilies',
  Calendar: 'isawa',
  Workspace: 'dusk',
}

function Print({ item, note }: { item: Command; note?: Note }) {
  const Glyph = item.icon
  const current = item.group === 'Ask AI' || (item.group === 'Write' && item.target !== 'new')
  const image = item.art ?? (current ? note?.cover : undefined) ?? art[item.group]
  return (
    <div className="command-print" aria-hidden="true">
      <div className="command-paper" key={image}>
        <div className="command-stamp" style={{ clipPath: cut }}>
          <div>
            {image ? (
              <Artwork id={image} y={current ? note?.coverY : undefined} thumb />
            ) : (
              <Bookplate name={item.label} />
            )}
          </div>
        </div>
      </div>
      <div className="postmark" key={item.target + ':' + item.label}>
        <svg viewBox="0 0 174 114" fill="none" stroke="currentColor">
          <circle cx="56" cy="57" r="44" strokeWidth="1.75" strokeDasharray="202 1 36 2 28 1" />
          <circle cx="56" cy="57" r="39.5" strokeWidth=".95" strokeDasharray="88 2 125 1 31 1" />
          <circle cx="56" cy="57" r="33" strokeWidth=".8" strokeDasharray="1 3.32" />
          {Array.from({ length: 5 }, (_, i) => (
            <path
              key={i}
              strokeWidth="1.15"
              d={'M105 ' + (37 + i * 10) + ' q8 -5 19 0 t22 0 t22 0'}
            />
          ))}
        </svg>
        {item.target === 'recall' ? <Ink /> : <Glyph strokeWidth={1.2} />}
      </div>
    </div>
  )
}
const explanation: Partial<Record<Command['target'], string>> = {
  recall: 'Search across your notes',
  grammar: 'Choose edits one at a time',
  create: 'Write from chosen sources',
  ask: 'Discuss this note or a passage',
  flashcards: 'Review a set before saving',
  quiz: 'Practice with multiple choice',
  scan: 'Turn ideas into linked notes',
}

function detail(item: Command, onlyAI: boolean) {
  if (item.folder) return item.folder
  if (onlyAI) return explanation[item.target]
}

type Props = {
  list: RefObject<HTMLDivElement | null>
  rows: Command[]
  matches: number
  row: number
  setIndex: (index: number) => void
  choose: (i: number) => void
  query: string
  note?: Note
  vault: string
}

export function CommandResults({
  list,
  rows,
  matches,
  row,
  setIndex,
  choose,
  query,
  note,
  vault,
}: Props) {
  const current = rows[row]
  const onlyAI = rows.length > 1 && rows.every((item) => item.group === 'Ask AI')
  const compact = matches >= rows.length && !rows.some((item) => detail(item, onlyAI))
  const scope =
    note &&
    current &&
    ((current.group === 'Ask AI' && current.target !== 'recall') ||
      [
        'outline',
        'cook',
        'cover',
        'source',
        'focus',
        'share',
        'move',
        'favorite',
        'saveTemplate',
        'history',
        'export',
        'pdf',
      ].includes(current.target))
      ? title(note.path)
      : vault
  return (
    <>
      <div className="find-columns command-columns">
        <div className="find-list">
          <div className="find-count" role="status">
            {!query
              ? 'Commands'
              : !matches
                ? 'No matching command'
                : matches === 1
                  ? '1 command'
                  : matches > 60
                    ? 'Top 60 commands'
                    : matches + ' commands'}
          </div>
          <div
            className={'search-results command-list' + (compact ? ' uniform' : '')}
            id="note-matches"
            role="listbox"
            aria-label="Commands"
            ref={list}
          >
            {rows.map((item, i) => {
              const Glyph = item.icon
              const info = detail(item, onlyAI)
              return (
                <Fragment key={item.target + ':' + (item.preset ?? '')}>
                  {i === matches && (
                    <div role="presentation" className="command-related">
                      Related commands
                    </div>
                  )}
                  <button
                    type="button"
                    className={row === i ? 'current' : ''}
                    role="option"
                    aria-selected={row === i}
                    id={'result-' + i}
                    tabIndex={-1}
                    onClick={() => choose(i)}
                    onPointerMove={(e) => {
                      if (e.pointerType === 'mouse' && (e.movementX || e.movementY)) setIndex(i)
                    }}
                  >
                    <span className="command-mark">
                      {item.art ? (
                        <Artwork id={item.art} thumb />
                      ) : item.target === 'recall' ? (
                        <Ink />
                      ) : (
                        <Glyph size={17} />
                      )}
                    </span>
                    <div>
                      <strong>{item.label}</strong>
                      {info && <small>{info}</small>}
                    </div>
                    {item.shortcut ? <kbd>{mod + item.shortcut}</kbd> : <ChevronRight size={14} />}
                  </button>
                </Fragment>
              )
            })}
            {!rows.length && (
              <button
                type="button"
                className="current"
                id="result-0"
                tabIndex={-1}
                role="option"
                aria-selected="true"
                onClick={() => choose(0)}
              >
                <Search size={16} />
                <div>
                  <strong>Find “{query}” in notes</strong>
                </div>
              </button>
            )}
          </div>
        </div>
        {current ? (
          <article className="command-peek">
            <Print item={current} note={note} />
            <div className="command-message" key={current.target + (current.preset ?? '')}>
              <span>
                {current.group} <i>·</i> {scope}
              </span>
              <h3>{current.label}</h3>
              <p>{current.hint}</p>
            </div>
            <button type="button" className="command-open" onClick={() => choose(row)}>
              {current.target === 'favorite'
                ? 'Apply'
                : current.target === 'export'
                  ? 'Download'
                  : current.target === 'new'
                    ? 'Continue'
                    : 'Open'}{' '}
              <ArrowRight size={15} />
            </button>
          </article>
        ) : (
          <article className="peek-empty">
            <Search size={22} />
            <h3>Search your notes</h3>
            <p>Look up this phrase in {vault} instead.</p>
            <button type="button" className="peek-open" onClick={() => choose(0)}>
              Find in notes <ArrowRight size={15} />
            </button>
          </article>
        )}
      </div>
    </>
  )
}
