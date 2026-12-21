import { useState } from 'react'
import { Check, FileText, Search } from 'lucide-react'
import type { Note } from '../core/model'
import { searchNotes } from '../core/search'
import { title, dirname } from '../core/paths'
import { Dialog } from '../ui'
export function Attachments({
  notes,
  current,
  linked,
  attach,
  close,
}: {
  notes: Note[]
  current: string
  linked: string[]
  attach: (ids: string[]) => void
  close: () => void
}) {
  const [query, search] = useState('')
  const [ids, set] = useState(linked)
  const matches = searchNotes(notes, query)
    .filter((m) => m.note.id !== current)
    .slice(0, 40)
  return (
    <Dialog title="Add notes to this request" close={close} className="ai-attach">
      <p className="explain">
        Choose up to four notes. Only their titles and text are included when you send the request.
      </p>
      <div className="attach-search">
        <Search size={16} />
        <input
          aria-label="Find notes"
          data-focus
          placeholder="Find a note…"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
      </div>
      <div className="attach-notes">
        {matches.map(({ note: n }) => {
          const checked = ids.includes(n.id)
          return (
            <button
              key={n.id}
              aria-pressed={checked}
              disabled={!checked && ids.length >= 4}
              onClick={() => set(checked ? ids.filter((id) => id !== n.id) : [...ids, n.id])}
            >
              <FileText size={16} />
              <span>
                {title(n.path)}
                <small>{dirname(n.path)}</small>
              </span>
              {checked && <Check size={16} />}
            </button>
          )
        })}
        {!matches.length && <p>No other notes found</p>}
      </div>
      <div className="form-end">
        <button className="button quiet" onClick={close}>
          Cancel
        </button>
        <button
          className="button primary"
          onClick={() => {
            attach(ids)
            close()
          }}
        >
          {ids.length ? 'Attach ' + ids.length : 'Done'}
        </button>
      </div>
    </Dialog>
  )
}
