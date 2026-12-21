import { useMemo, useState } from 'react'
import { Bookmark, ChevronDown, Folder, Link2, X } from 'lucide-react'
import { Dialog, IconButton, mod } from '../ui'
import { makeNote } from '../core/model'
import { quoteMarkdown, quoteSection, quoteTitle, type PassageNote } from '../core/quotes'
import { availablePath, cleanTitle, title, validatePath } from '../core/paths'
import { message, type Notebook } from '../core/store'
import { foldersFor } from '../core/templates'
import { Artwork } from './Covers'
import './clipping.css'

type Props = {
  book: Notebook
  quote: PassageNote
  close: () => void
  saved: (id: string) => void
}

function BookmarkArt({ id }: { id: string }) {
  return (
    <div className="quote-ribbon" aria-hidden="true">
      <div>
        <Artwork id={id} thumb />
      </div>
      <svg viewBox="0 0 46 60" fill="none" stroke="var(--accent)" strokeWidth="1.5">
        <path d="M22 49C39 33 4 25 14 9C24-5 41 17 24 46M21 45C38 34 8 24 16 11C24-1 35 17 23 43" />
        <path d="M18 45Q23 39 29 44M19 48Q24 42 28 46" />
      </svg>
    </div>
  )
}

export default function Clipping({ book, quote, close, saved }: Props) {
  const { notes, vault } = book.state()
  const { source, text } = quote
  const heading = useMemo(() => quoteSection(quote), [quote])
  const folders = useMemo(() => foldersFor(vault, notes), [vault, notes])
  const [folder, choose] = useState(vault.defaultFolder ?? '')
  const [extra, setExtra] = useState(false)
  const [custom, nameFolder] = useState('')
  const [name, rename] = useState(() => quoteTitle(text))
  const [thought, write] = useState('')
  const [error, warn] = useState('')
  const directory = extra ? custom.trim() : folder
  const live = notes.find((n) => n.id === source.id && !n.trashed)
  const changed = !live || live.text !== source.text
  const page = live ?? source
  const filename = cleanTitle(name)
    .replace(/\.(?:md|tex)$/i, '')
    .trim()
  const destination = useMemo(() => {
    if (!name.trim() || !filename || (extra && !directory)) return ''
    try {
      if (directory) validatePath(directory, true)
      return availablePath(
        directory,
        filename,
        notes.filter((n) => !n.trashed).map((n) => n.path),
        '.md',
      )
    } catch {
      return ''
    }
  }, [notes, directory, filename, extra, name])
  const hint =
    destination && title(destination) !== name.trim()
      ? 'File name · ' + title(destination) + '.md'
      : !destination && name.trim() && (!extra || custom.trim())
        ? 'Check the title or folder name.'
        : ''
  function keep() {
    if (!destination || changed) return
    const fresh = book.state().notes.find((n) => n.id === source.id && !n.trashed)
    if (!fresh || fresh.text !== source.text) return
    try {
      const note = makeNote(destination, quoteMarkdown(fresh, text, heading, thought))
      book.addNotes([note], { open: false })
      saved(note.id)
    } catch (e) {
      warn(message(e))
    }
  }
  return (
    <Dialog title="Save a passage" className="passage-note" close={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          keep()
        }}
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && !e.nativeEvent.isComposing) {
            e.preventDefault()
            keep()
          }
        }}
      >
        <div className="clipping-paper">
          <BookmarkArt id={page.cover ?? 'inokashira'} />
          <div className="clipping-from">
            <Link2 size={15} />
            <span>{title(page.path)}</span>
            {heading && (
              <>
                <i>/</i>
                <span>{heading}</span>
              </>
            )}
          </div>
          <blockquote dir="auto" tabIndex={0}>
            {text}
          </blockquote>
          <textarea
            aria-label="Your thoughts"
            placeholder="What stood out to you?"
            rows={3}
            maxLength={32000}
            value={thought}
            onChange={(e) => write(e.target.value)}
            dir="auto"
            data-focus={matchMedia('(pointer:coarse)').matches ? undefined : ''}
          />
        </div>
        <label className="clip-title">
          Title
          <span className="clip-filename" data-value={name}>
            <textarea
              rows={1}
              value={name}
              onChange={(e) => rename(e.target.value.replace(/[\r\n]/g, ' '))}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.nativeEvent.isComposing && !e.metaKey && !e.ctrlKey) {
                  e.preventDefault()
                  e.currentTarget.blur()
                }
              }}
              aria-label="Passage title"
              maxLength={132}
              placeholder="New note"
              spellCheck={false}
              required
            />
          </span>
        </label>
        {hint && (
          <p className="clip-hint" role="status">
            {hint}
          </p>
        )}
        {changed && (
          <p role="alert" className="danger">
            The source changed. Select the passage again to save it.
          </p>
        )}
        {error && (
          <p role="alert" className="danger">
            {error}
          </p>
        )}
        <div className="clip-actions">
          {extra ? (
            <div className="clip-folder">
              <Folder size={16} />
              <input
                aria-label="New folder path"
                placeholder="Books/Quotes"
                value={custom}
                required
                spellCheck={false}
                autoFocus
                onChange={(e) => nameFolder(e.target.value)}
              />
              <IconButton
                icon={X}
                size={15}
                label="Use an existing folder"
                onClick={() => setExtra(false)}
              />
            </div>
          ) : (
            <label className="clip-folder" title={'Save to ' + (folder || vault.name)}>
              <Folder size={16} />
              <span>{folder || vault.name}</span>
              <ChevronDown size={14} />
              <select
                aria-label="Save to"
                value={folder}
                onChange={(e) => {
                  if (e.target.value === ':new') setExtra(true)
                  else choose(e.target.value)
                }}
              >
                {folders.map((f) => (
                  <option key={f} value={f}>
                    {f || vault.name + ' · root'}
                  </option>
                ))}
                <option value=":new">New folder…</option>
              </select>
            </label>
          )}
          <button
            className="button primary"
            disabled={!destination || changed}
            title={mod + 'Enter'}
          >
            <Bookmark size={15} /> Save passage
          </button>
        </div>
      </form>
    </Dialog>
  )
}
