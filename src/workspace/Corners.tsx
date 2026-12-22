import { isMac } from '../ui'
import { Ink } from '../ai/Ink'
import './leaves.css'

type Props = {
  notes?: boolean
  ai?: boolean
  empty?: boolean
  toggle?: { notes: () => void; ai: () => void }
}
const key = isMac ? '⌘' : 'Ctrl '
// The two corners never move. The same spot opens a leaf and closes it.
export function Corners({ notes = false, ai = false, empty, toggle }: Props) {
  const still = toggle ? undefined : -1
  return (
    <>
      <button
        type="button"
        className="corner corner-notes"
        aria-label="Notes"
        aria-expanded={notes}
        onClick={toggle?.notes}
        tabIndex={still}
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true">
          <path d="M4 7.25h16" />
          <path d="M4 12h16" />
          <path d="M4 16.75h16" />
        </svg>
        <span className="corner-hint" aria-hidden="true">
          Notes <kbd>{key}[</kbd>
        </span>
      </button>
      {!empty && (
        <button
          type="button"
          className="corner corner-ai"
          aria-label="Assistant"
          aria-expanded={ai}
          onClick={toggle?.ai}
          tabIndex={still}
        >
          <Ink />
          <span className="corner-hint" aria-hidden="true">
            Assistant <kbd>{key}]</kbd>
          </span>
        </button>
      )}
    </>
  )
}
