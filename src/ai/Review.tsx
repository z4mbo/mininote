import { useMemo, useState } from 'react'
import { diffWordsWithSpace } from 'diff'
import { Check, ChevronRight, Copy, FilePlus2, GraduationCap, Link2, Waypoints } from 'lucide-react'
import type { Note } from '../core/model'
import { title } from '../core/paths'
import { foldersFor } from '../core/templates'
import { ReviewCards } from '../study/ReviewCards'
import { Margins } from './Margins'
import { linkIndex } from '../core/links'
import { citedMarkdown, type Evidence } from './evidence'
import { Citations } from './Citations'
import { message, type Notebook } from '../core/store'
import { linkPlan, saveDeckPlan, safeName, type Output } from './tasks'
import { asRevision, changesSyntax, locate, type Passage } from './passage'
import type { Deck } from '../study/decks'

export type ReviewState = {
  passage?: Passage | null
  source: Note
  evidence?: Evidence[]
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
  open: (id: string, terms?: string[]) => void
  study: (id: string) => void
  graph: () => void
  repeat: () => void
  followUp: (answer: string) => void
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

export function Review({
  book,
  review,
  close,
  notify,
  open,
  study,
  graph,
  repeat,
  followUp,
}: Props) {
  const { notes, vault } = book.state()
  const { source, context, output: o } = review
  const [error, setError] = useState('')
  const [draft, setDraft] = useState(
    o.kind === 'grammar' || o.kind === 'answer' ? o.text : o.kind === 'create' ? o.body : '',
  )
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(
    o.kind === 'create'
      ? safeName(o.title)
      : safeName(review.instruction.slice(0, 70) || title(source.path) + ' · Notes'),
  )
  const [directory, setDirectory] = useState(
    o.kind === 'scan'
      ? (vault.defaultFolder ?? 'Connections')
      : o.kind === 'flashcards' || o.kind === 'quiz'
        ? 'Study'
        : (vault.defaultFolder ?? ''),
  )
  const [inline, setInline] = useState(review.passage !== null)
  const [approveSyntax, setApproveSyntax] = useState(false)
  const [focused, focus] = useState(0)
  const folders = Array.from(
    new Set([
      ...foldersFor(vault, notes),
      ...(o.kind === 'scan' ? ['Connections'] : []),
      directory,
    ]),
  )
  const folder = (
    <label className="ai-directory">
      <span>Save to</span>
      <select value={directory} onChange={(e) => setDirectory(e.target.value)}>
        {folders.map((p) => (
          <option key={p} value={p}>
            {p || vault.name + ' · root'}
          </option>
        ))}
      </select>
    </label>
  )
  const [done, setDone] = useState('')
  const [terms, setTerms] = useState(o.kind === 'scan' ? o.terms : [])
  const [selected, setSelected] = useState(() => terms.map((_, i) => i < 4))
  const resolve = useMemo(() => linkIndex(notes), [notes])
  const plan = useMemo(
    () =>
      o.kind === 'scan'
        ? linkPlan(
            source,
            notes,
            terms.filter((t, i) => selected[i] && t.title.trim() && t.body.trim()),
            directory,
            inline,
            review.passage,
          )
        : null,
    [o, source, notes, terms, selected, directory, inline, review.passage],
  )
  const current = notes.find((n) => n.id === source.id && !n.trashed)
  const changed = current?.text !== source.text || current?.path !== source.path
  const exact = useMemo(
    () =>
      o.kind !== 'grammar'
        ? null
        : review.passage === undefined
          ? locate(source.text, context)
          : review.passage,
    [o.kind, review.passage, source.text, context],
  )
  const candidate = useMemo(
    () => (exact ? asRevision(source.text, exact, draft) : source.text),
    [exact, draft, source.text],
  )
  const syntax = useMemo(
    () => !!exact && candidate !== source.text && changesSyntax(source.text, candidate),
    [exact, source.text, candidate],
  )
  const [deck, updateDeck] = useState<Deck | null>(
    o.kind === 'flashcards' || o.kind === 'quiz' ? o : null,
  )
  const [editingCard, editCard] = useState(false)
  const sources = review.evidence
  const outdated = sources?.some(
    (s) =>
      !notes.some(
        (n) => n.id === s.note.id && !n.trashed && n.path === s.note.path && n.text === s.note.text,
      ),
  )
  const finalDraft = sources ? citedMarkdown(draft, sources) : draft
  function apply() {
    setError('')
    try {
      if (o.kind === 'grammar') {
        if (!exact)
          throw new Error(
            'The selected passage can’t be matched uniquely. Copy the revision where it belongs.',
          )
        if (syntax && !approveSyntax) throw new Error('Review the changes to protected text first.')
        book.applyDraft(source, candidate)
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
        const n = saveDeckPlan(
          source,
          notes,
          deck,
          directory,
          sources?.map((s) => s.note),
        )
        book.addNotes([n])
        close()
        study(n.id)
        notify('Saved in ' + (directory || vault.name))
      } else {
        const id = book.create(directory, safeName(name) + '.md', finalDraft)
        open(id)
        notify('Saved as a new note')
      }
    } catch (e) {
      setError(message(e))
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(finalDraft)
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
        <p>
          {plan?.inline
            ? 'Matched words now open their notes.'
            : 'Open the graph to see your new links.'}
        </p>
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
  const saveFields = (
    <div className="form">
      <label>
        Title
        <input value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      {folder}
    </div>
  )
  const saveAs = o.kind === 'answer' || o.kind === 'create'
  const disabled =
    outdated ||
    editingCard ||
    (o.kind === 'grammar' &&
      (candidate === source.text || !exact || changed || (syntax && !approveSyntax))) ||
    (plan && (!plan.links.length || changed)) ||
    (!deck && !plan && (!draft.trim() || (saveAs && !name.trim())))
  return (
    <div className="ai-review">
      {plan ? (
        <>
          <h3>Connect ideas</h3>
          <p>
            {review.local ? 'Excerpts found on this device.' : 'Drafts from your AI provider.'}{' '}
            Select an idea to link it. Expand a row to edit the draft.
          </p>
          {folder}
          {review.passage === null ? (
            <p>This selection contains formatting. Links will go at the end of the note.</p>
          ) : (
            <label className="placement">
              <input
                type="checkbox"
                checked={inline}
                onChange={(e) => setInline(e.target.checked)}
              />
              {review.passage ? 'Link words in the selection' : 'Link words in the text'}
            </label>
          )}
          {!changed && !review.passage && inline && (
            <Margins terms={terms} selected={selected} focus={focused} />
          )}
          <div className="term-list">
            {terms.map((term, i) => {
              const target = resolve(safeName(term.title), source.path)
              const exists = target && target.id === source.id
              return (
                <div
                  data-term={i}
                  onMouseEnter={() => focus(i)}
                  onFocus={() => focus(i)}
                  className={
                    'term ' + (selected[i] ? 'checked ' : '') + (focused === i ? 'traced' : '')
                  }
                  key={i}
                >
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
          {plan.links.length > 0 && (
            <p className="link-summary">
              {plan.inline > 0 ? plan.inline + ' in the text' : ' '}
              {plan.appended > 0 ? (plan.inline ? ' · ' : '') + plan.appended + ' at the end' : ''}
            </p>
          )}
          {!!selected.some(Boolean) && !plan.links.length && (
            <p>No new links to add. Try different keywords.</p>
          )}
        </>
      ) : deck ? (
        <>
          <h3>
            {deck.cards.length} {deck.kind === 'flashcards' ? 'flashcards' : 'questions'}
          </h3>
          <p>
            {review.local
              ? 'Fill in the missing words from your notes.'
              : 'Check each answer against the source.'}{' '}
            Your set will also appear in Study.
          </p>
          {folder}
          <ReviewCards deck={deck} change={updateDeck} editing={editCard} />
        </>
      ) : (
        <>
          <h3>
            {sources
              ? review.instruction
              : o.kind === 'grammar'
                ? o.text === context
                  ? 'Looks good'
                  : 'Suggested edits'
                : o.kind === 'answer'
                  ? 'Answer'
                  : 'Draft note'}
          </h3>
          {saveAs && !sources && saveFields}
          {editing ? (
            <textarea
              className="field draft"
              aria-label="Edit draft"
              rows={10}
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value)
                setApproveSyntax(false)
              }}
            />
          ) : o.kind === 'grammar' ? (
            <Changes before={context} after={draft} />
          ) : sources ? (
            <Citations draft={draft} sources={sources} />
          ) : (
            <div className="ai-text">{draft}</div>
          )}
          <div className="ai-tools">
            <button onClick={() => setEditing(!editing)}>
              {editing ? 'Review' : 'Edit draft'}
            </button>
            {o.kind === 'answer' && !sources && (
              <button onClick={() => followUp(draft)}>Ask a follow-up</button>
            )}
            <button onClick={copy}>
              <Copy size={13} />
              Copy
            </button>
          </div>
          {saveAs && sources && saveFields}
          {syntax && (
            <label className="placement">
              <input
                type="checkbox"
                checked={approveSyntax}
                onChange={(e) => setApproveSyntax(e.target.checked)}
              />
              This edit changes links, tags, metadata, math or code. Allow those changes.
            </label>
          )}
          {o.kind === 'grammar' && !exact && (
            <p>
              The selection is formatted or occurs more than once. Copy your revision into the right
              place.
            </p>
          )}
        </>
      )}
      {outdated && (
        <p role="status">A source changed. Search again to review the latest passages.</p>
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
