import { useMemo, useState } from 'react'
import { diffWordsWithSpace } from 'diff'
import { Check, ChevronRight, Copy, FilePlus2, GraduationCap, Link2, Waypoints } from 'lucide-react'
import type { Note } from '../core/model'
import { foldersOf, join, title } from '../core/paths'
import { linkIndex } from '../core/links'
import { message, type Notebook } from '../core/store'
import { linkPlan, saveDeckPlan, safeName, type Output } from './tasks'
import type { Deck } from '../study/decks'

export type ReviewState = {
  source: Note
  output: Output
  context: string
  local?: boolean
  instruction: string
}
type Props = {
  book: Notebook
  review: ReviewState
  notify: (msg: string) => void
  close: () => void
  open: (id: string) => void
  study: (id: string) => void
  graph: () => void
  repeat: () => void
}
export function Changes({ before, after }: { before: string; after: string }) {
  const parts = useMemo(
    () => diffWordsWithSpace(before, after, { timeout: 160, maxEditLength: 1600 }),
    [before, after],
  )
  return (
    <div className="ai-text">
      {parts?.map((part, i) =>
        part.added ? (
          <ins key={i}>{part.value}</ins>
        ) : part.removed ? (
          <del key={i}>{part.value}</del>
        ) : (
          part.value
        ),
      ) ?? after}
    </div>
  )
}

export function DeckPreview({ deck }: { deck: Deck }) {
  return (
    <div className="ai-deck">
      {deck.cards.map((c, i) => (
        <details key={i} open={i === 0}>
          <summary>
            <b>{String(i + 1).padStart(2, '0')}</b>
            {c.question}
            <ChevronRight size={14} />
          </summary>
          {'answer' in c ? (
            <p>{c.answer}</p>
          ) : (
            <>
              {c.choices.map((choice, j) => (
                <p key={j} className={j === c.correct ? 'correct' : ''}>
                  {String.fromCharCode(65 + j)}. {choice}
                  {c.correct === j && <Check size={14} />}
                </p>
              ))}
              <p>{c.explanation}</p>
            </>
          )}
        </details>
      ))}
    </div>
  )
}

export function Review({ book, review, close, notify, open, study, graph, repeat }: Props) {
  const { notes, vault } = book.state()
  const { source, context, output: o } = review
  const [error, setError] = useState('')
  const [draft, setDraft] = useState(
    o.kind === 'grammar' || o.kind === 'answer' ? o.text : o.kind === 'create' ? o.body : '',
  )
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(
    o.kind === 'create'
      ? o.title
      : safeName(review.instruction.slice(0, 70) || title(source.path) + ' · Notes'),
  )
  const [directory, setDirectory] = useState(vault.defaultFolder ?? '')
  const [done, setDone] = useState('')
  const [terms, setTerms] = useState(o.kind === 'scan' ? o.terms : [])
  const [selected, setSelected] = useState(() => terms.map((_, i) => i < 4))
  const resolve = useMemo(() => linkIndex(notes), [notes])
  const plan =
    o.kind === 'scan'
      ? linkPlan(
          source,
          notes,
          terms.filter((t, i) => selected[i] && t.title.trim() && t.body.trim()),
        )
      : null
  const current = notes.find((n) => n.id === source.id && !n.trashed)
  const changed = current?.text !== source.text || current?.path !== source.path
  const index = source.text.indexOf(context)
  const exact = index >= 0 && source.text.lastIndexOf(context) === index
  const deck = o.kind === 'flashcards' || o.kind === 'quiz' ? o : null
  function apply() {
    setError('')
    try {
      if (o.kind === 'grammar') {
        if (!exact)
          throw new Error(
            'The selected passage can’t be matched uniquely. Copy the revision where it belongs.',
          )
        const adjusted = source.text.includes('\r\n') ? draft.replace(/\r?\n/g, '\r\n') : draft
        const originalEnding = context.match(/\r?\n$/)?.[0] ?? ''
        const next =
          source.text.slice(0, index) +
          adjusted +
          (adjusted.endsWith('\n') ? '' : originalEnding) +
          source.text.slice(index + context.length)
        book.applyDraft(source, next)
        close()
        notify('Revision applied · Saved in version history')
      } else if (plan) {
        book.applyDraft(source, plan.updated, plan.added)
        setDone(
          plan.links.length +
            ' ' +
            (plan.links.length === 1 ? 'connection' : 'connections') +
            ' saved',
        )
      } else if (deck) {
        const n = saveDeckPlan(source, notes, deck)
        book.addNotes([n])
        close()
        study(n.id)
        notify('Saved in Study')
      } else {
        const id = book.create(directory, safeName(name) + '.md', draft)
        open(id)
        notify('Saved as a new note')
      }
    } catch (e) {
      setError(message(e))
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(draft)
      notify('Copied')
    } catch {
      setEditing(true)
      setError('Select the text and copy it manually.')
    }
  }
  if (done)
    return (
      <section className="ai-done">
        <span>
          <Waypoints size={24} />
        </span>
        <h3>{done}</h3>
        <p>Your new links are at the end of the note.</p>
        <button
          className="button primary"
          onClick={() => {
            close()
            graph()
          }}
        >
          Explore graph <ChevronRight />
        </button>
        <button className="button quiet" onClick={close}>
          Back to writing
        </button>
      </section>
    )
  const saveAs = o.kind === 'answer' || o.kind === 'create'
  const disabled =
    (o.kind === 'grammar' && (draft === context || !exact || changed)) ||
    (plan && (!plan.links.length || changed)) ||
    (!deck && !plan && (!draft.trim() || (saveAs && !name.trim())))
  return (
    <div className="ai-review">
      {plan ? (
        <>
          <h3>Connect ideas</h3>
          <p>
            {review.local ? 'Excerpts found on this device.' : 'Drafts from your AI provider.'}{' '}
            Choose what to link. New pages go in Connections.
          </p>
          <div className="term-list">
            {terms.map((term, i) => {
              const target = resolve(safeName(term.title), source.path)
              const exists = target && target.id === source.id
              return (
                <div className={'term ' + (selected[i] ? 'checked' : '')} key={i}>
                  <label>
                    <input
                      type="checkbox"
                      disabled={exists}
                      checked={selected[i] && !exists}
                      onChange={() => setSelected(selected.map((s, k) => (k === i ? !s : s)))}
                    />
                    <span>
                      {term.title || 'Untitled'}
                      <small>
                        {exists ? 'This note' : target ? 'Link existing note' : 'Create note'}
                      </small>
                    </span>
                  </label>
                  <details>
                    <summary aria-label={'Review ' + term.title}>
                      <ChevronRight size={15} />
                    </summary>
                    <input
                      className="field"
                      aria-label="Connection title"
                      value={term.title}
                      onChange={(e) =>
                        setTerms(
                          terms.map((t, k) => (k === i ? { ...t, title: e.target.value } : t)),
                        )
                      }
                    />
                    {target ? (
                      <p>{target.path} will stay unchanged.</p>
                    ) : (
                      <textarea
                        rows={5}
                        aria-label="Linked draft"
                        className="field"
                        value={term.body}
                        onChange={(e) =>
                          setTerms(
                            terms.map((t, k) => (k === i ? { ...t, body: e.target.value } : t)),
                          )
                        }
                      />
                    )}
                  </details>
                </div>
              )
            })}
          </div>
          {!!selected.some(Boolean) && !plan.links.length && (
            <p>No new links to add. Try different keywords.</p>
          )}
        </>
      ) : deck ? (
        <>
          <h3>
            {deck.cards.length} {deck.kind === 'flashcards' ? 'flashcards' : 'questions'}
          </h3>
          <p>Review the answers before saving. You can edit the Markdown file in Study later.</p>
          <DeckPreview deck={deck} />
        </>
      ) : (
        <>
          <h3>
            {o.kind === 'grammar'
              ? o.text === context
                ? 'Looks good'
                : 'Suggested edits'
              : o.kind === 'answer'
                ? 'Answer'
                : 'Draft note'}
          </h3>
          {saveAs && (
            <div className="form">
              <label>
                Title
                <input value={name} onChange={(e) => setName(e.target.value)} />
              </label>
              <label>
                Save to
                <select value={directory} onChange={(e) => setDirectory(e.target.value)}>
                  <option value="">{vault.name}</option>
                  {foldersOf([
                    ...notes.filter((n) => !n.trashed).map((n) => n.path),
                    ...vault.folders.map((p) => join(p, '_')),
                    join(directory, '_'),
                  ]).map((p) => (
                    <option key={p}>{p}</option>
                  ))}
                </select>
              </label>
            </div>
          )}
          {editing ? (
            <textarea
              className="field draft"
              aria-label="Edit draft"
              rows={10}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
            />
          ) : o.kind === 'grammar' ? (
            <Changes before={context} after={draft} />
          ) : (
            <div className="ai-text">{draft}</div>
          )}
          <div className="ai-tools">
            <button onClick={() => setEditing(!editing)}>
              {editing ? 'Review' : 'Edit draft'}
            </button>
            <button onClick={copy}>
              <Copy size={13} />
              Copy
            </button>
          </div>
          {o.kind === 'grammar' && !exact && (
            <p>
              The selection is formatted or occurs more than once. Copy your revision into the right
              place.
            </p>
          )}
        </>
      )}
      {changed && (plan || o.kind === 'grammar') && (
        <p role="status">The source changed. Start again with the latest version.</p>
      )}
      {error && (
        <p className="danger" role="alert">
          {error}
        </p>
      )}
      <div className="ai-apply">
        <button className="button quiet" onClick={repeat}>
          Go back
        </button>
        <button className="button primary" disabled={!!disabled} onClick={apply}>
          {plan ? (
            <>
              <Link2 />
              Link {plan.links.length || ''} {plan.links.length === 1 ? 'note' : 'notes'}
            </>
          ) : deck ? (
            <>
              <GraduationCap />
              Save & study
            </>
          ) : o.kind === 'grammar' ? (
            <>
              <Check />
              Apply changes
            </>
          ) : (
            <>
              <FilePlus2 />
              Save note
            </>
          )}
        </button>
      </div>
    </div>
  )
}
