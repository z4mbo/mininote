import { type ReactNode } from 'react'
import { mod } from '../ui'
import { Ink } from '../ai/Ink'
import './dock.css'

export type DockAction = 'notes' | 'search' | 'graph' | 'ask' | 'study' | 'more' | 'new'
const labels: Record<DockAction, string> = {
  notes: 'Notes',
  search: 'Find a note',
  graph: 'Graph',
  ask: 'Ask AI',
  study: 'Study',
  more: 'Note options',
  new: 'New note',
}
const display: Record<DockAction, string> = {
  ...labels,
  search: 'Search',
  new: 'New',
  more: 'More',
}
const shortcuts: Partial<Record<DockAction, string>> = {
  notes: mod + '\\',
  search: mod + 'K',
  graph: mod + 'G',
  ask: mod + 'J',
  study: mod + '⇧L',
  new: mod + '⇧M',
}
const icons = {
  notes: (
    <>
      <path d="M4.6 5.3v13.4M8.8 5.3v13.4" />
      <path d="m13.3 5.9 3.3-.9 3.55 12.95-3.34.95zM14.4 9.6l3.2-.91" />
    </>
  ),
  search: (
    <>
      <circle cx="10.65" cy="10.65" r="6.95" />
      <path d="m15.9 15.9 4.65 4.65" />
    </>
  ),
  graph: (
    <>
      <path d="m7.1 8.15 7.6-2m-8.85 3.9 2.3 6.05m.8-7.22 6.9 5.1m.85-5.8.8 4.9m-6.02 4.2 4.35-1" />
      <circle cx="5.4" cy="7.9" r="2.25" />
      <circle cx="16.5" cy="5.35" r="2.15" />
      <circle cx="9.05" cy="18.19" r="2.35" />
      <circle cx="18.5" cy="15.12" r="2.9" />
    </>
  ),
  study: (
    <>
      <rect x="3.9" y="6.9" width="16.2" height="12.3" rx="2.6" transform="rotate(-8 12 13)" />
      <path d="m6.8 3.2 11.46-.02q2.35 0 2.57 2.03M7.6 10.83l5.64-.79m-5.17 4 8.5-1.21" />
    </>
  ),
  more: (
    <g stroke="none" fill="currentColor">
      <circle cx="5" cy="12" r="1.73" />
      <circle cx="12" cy="12" r="1.73" />
      <circle cx="19" cy="12" r="1.73" />
    </g>
  ),
  new: <path d="M12 4.5v15M4.5 12h15" />,
}

type Props = {
  actions?: Record<DockAction, () => void>
  library?: boolean
  ai?: boolean
  options?: boolean
  empty?: boolean
  onWake?: () => void
  children?: ReactNode
}
export function ToolDock({ actions, library, ai, options, empty, onWake, children }: Props) {
  function key(id: DockAction, active?: boolean) {
    const disabled = empty && (id === 'ask' || id === 'more')
    return (
      <button
        type="button"
        className={'tool-key tool-' + id}
        key={id}
        aria-label={labels[id]}
        aria-pressed={active}
        disabled={disabled}
        onClick={actions?.[id]}
        tabIndex={actions ? undefined : -1}
      >
        {id === 'ask' ? (
          <span className="seal">
            <Ink />
            <span>Ask AI</span>
          </span>
        ) : (
          <>
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              {icons[id]}
            </svg>
            <span className="tool-label">{display[id]}</span>
          </>
        )}
        <span className="dock-hint" aria-hidden="true">
          {labels[id]}
          {shortcuts[id] && <kbd>{shortcuts[id]}</kbd>}
        </span>
      </button>
    )
  }
  return (
    <nav className="writing-dock" aria-label="Workspace" onFocusCapture={onWake}>
      {key('notes', library)}
      {key('search')}
      {key('graph')}
      {key('ask', ai)}
      {key('study')}
      <div className="menu-anchor">
        {key('more', options)}
        {children}
      </div>
      {key('new')}
    </nav>
  )
}
