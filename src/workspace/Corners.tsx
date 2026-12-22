import { isMac } from '../ui'
import { Ink } from '../ai/Ink'
import type { Side } from './useSlide'
import './leaves.css'

type Props = {
  notes?: boolean
  ai?: boolean
  empty?: boolean
  toggle?: (side: Side) => void
  back?: () => void
}
const key = isMac ? '⌘' : 'Ctrl '
function Cross() {
  return (
    <svg className="corner-cross" viewBox="0 0 24 24" fill="none" stroke="currentColor">
      <path d="M8 8l8 8" pathLength={1} />
      <path d="M16 8l-8 8" pathLength={1} />
    </svg>
  )
}
// The two corners never move. The same spot opens a leaf and closes it.
export function Corners({ notes = false, ai = false, empty, toggle, back }: Props) {
  const still = toggle ? undefined : -1
  return (
    <>
      <button
        type="button"
        className="corner corner-notes"
        aria-label="Notes"
        aria-expanded={notes}
        onClick={() => toggle?.('notes')}
        tabIndex={still}
      >
        <svg
          className="notebook"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          aria-hidden="true"
        >
          <rect x="5" y="3.75" width="14.5" height="16.5" rx="2.75" />
          <path className="spine" d="M9.25 3.75v16.5" />
          <path d="M3.25 8.25h3.5M3.25 12h3.5M3.25 15.75h3.5" />
          <path className="tuck" d="M15.6 9.25L12.85 12l2.75 2.75" pathLength={1} />
        </svg>
        <span className="corner-hint" aria-hidden="true">
          {notes ? 'Close' : 'Notes'} <kbd>{key}[</kbd>
        </span>
      </button>
      {back ? (
        <button
          key="back"
          type="button"
          className="corner corner-back"
          aria-label="Back to notes"
          onClick={back}
        >
          <Cross />
          <span className="corner-hint" aria-hidden="true">
            Back to the page <kbd>Esc</kbd>
          </span>
        </button>
      ) : (
        !empty && (
          <button
            key="ai"
            type="button"
            className="corner corner-ai"
            aria-label="Assistant"
            aria-expanded={ai}
            onClick={() => toggle?.('ai')}
            tabIndex={still}
          >
            <Ink />
            <Cross />
            <span className="corner-hint" aria-hidden="true">
              {ai ? 'Close' : 'Assistant'} <kbd>{key}]</kbd>
            </span>
          </button>
        )
      )}
    </>
  )
}
