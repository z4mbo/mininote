import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Check, Globe2, PencilLine, Users } from 'lucide-react'
import type { Note } from '../core/model'
import type { Id } from '../../convex/_generated/dataModel'
import { isTex, title } from '../core/paths'
import { Artwork } from '../workspace/Covers'
import { DraftPage } from '../ai/DraftPage'
import { sourceRecommended } from '../editor/extensions'
import { Feedback } from './session'
import { sharedCopy } from './prepare'
import { applyUpdates, compareCopies, sameCopy, type Edition } from './changes'
import { SelectUpdates } from './SelectUpdates'
import './copy.css'

type Published = { slug: string; updated: number }
export type Destination =
  | { type: 'publish'; previous: Published | null }
  | { type: 'team'; name: string; id?: Id<'spaces'> }

type Props = {
  note: Note
  cover?: string
  destination: Destination
  current?: Published
  previous?: (Edition & Published) | null
  busy: boolean
  error: string
  back: () => void
  submit: (copy: Edition) => void
}
function prepare(note: Note, cover: string | undefined, previous: Props['previous']) {
  const tex = isTex(note.path)
  const { markdown, omitted } = sharedCopy(note.text, tex ? 'tex' : 'md')
  const latest = {
    title: title(note.path),
    markdown,
    cover,
    coverY: cover ? note.coverY : undefined,
  }
  // Never spread a backend record into a mutation. Only these four fields
  // form the copy. A previous publication starts with no changes selected.
  const published = previous
    ? {
        title: previous.title,
        markdown: previous.markdown,
        cover: previous.cover,
        coverY: previous.coverY,
      }
    : undefined
  return {
    note,
    tex,
    latest,
    published,
    omitted,
    comparison: published ? compareCopies(published, latest) : undefined,
  }
}
type Stage = 'changes' | 'preview' | 'edit'

export function ReviewCopy({
  note,
  cover,
  destination,
  current,
  previous,
  busy,
  error,
  back,
  submit,
}: Props) {
  const [basis] = useState(() => prepare(note, cover, previous))
  const { note: original, tex, latest, published, comparison } = basis
  const [selected, select] = useState<ReadonlySet<number>>(() => new Set())
  const [draft, setDraft] = useState<Edition>(published ?? latest)
  const [edited, change] = useState<Edition>(draft)
  const [stage, mode] = useState<Stage>(comparison ? 'changes' : 'preview')
  const [manual, write] = useState(false)
  const [omitted, removed] = useState(basis.omitted)
  const headline = useRef<HTMLHeadingElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const team = destination.type === 'team'
  const editing = stage === 'edit'
  const choosing = stage === 'changes'
  const stale =
    note.path !== original.path ||
    note.text !== original.text ||
    note.cover !== original.cover ||
    note.coverY !== original.coverY ||
    (!team &&
      (destination.previous?.updated !== current?.updated ||
        destination.previous?.slug !== current?.slug ||
        destination.previous?.updated !== previous?.updated ||
        destination.previous?.slug !== previous?.slug))
  const titleLimit = team ? 120 : 240
  const copy = editing ? edited : draft
  const problem = stale
    ? 'The original or the published copy changed. Go back to review a fresh copy.'
    : !copy.title.trim()
      ? 'Give this copy a title.'
      : copy.title.trim().length > titleLimit
        ? 'Choose a shorter title for this copy.'
        : copy.markdown.length > 180000
          ? 'Shorten the copy to 180,000 characters or fewer.'
          : ''
  const unchanged = published && sameCopy(published, draft)
  const action = team
    ? destination.id
      ? 'Copy to workspace'
      : 'Create and copy note'
    : published
      ? 'Update copy'
      : 'Publish note'
  const titleText = choosing ? 'Select updates' : team ? 'Workspace copy' : 'Public copy'
  useEffect(() => {
    headline.current?.focus({ preventScroll: true })
    if (scroller.current) scroller.current.scrollTop = 0
  }, [stage])
  function choose(included: Set<number>) {
    if (!comparison) return
    select(included)
    setDraft(applyUpdates(comparison, included))
  }
  function returnToReview() {
    if (editing) mode('preview')
    else if (comparison && !choosing && !manual) mode('changes')
    else back()
  }
  function review() {
    if (editing && !sameCopy(draft, edited)) {
      const clean =
        edited.markdown === draft.markdown
          ? { markdown: edited.markdown, omitted: [] }
          : sharedCopy(edited.markdown, tex ? 'tex' : 'md')
      setDraft({ ...edited, title: edited.title.trim(), markdown: clean.markdown })
      if (clean.omitted.length) removed([...new Set([...omitted, ...clean.omitted])])
      write(true)
    }
    mode('preview')
  }
  return (
    <section className="copy-view">
      <div className="copy-subhead">
        <button
          type="button"
          disabled={busy}
          onClick={returnToReview}
          aria-label={editing ? 'Cancel edits' : 'Back'}
        >
          <ArrowLeft size={15} /> {editing ? 'Cancel' : 'Back'}
        </button>
        <h3 ref={headline} tabIndex={-1}>
          {titleText}
        </h3>
        {stage === 'preview' && (
          <button
            type="button"
            onClick={() => {
              change(draft)
              mode('edit')
            }}
            disabled={busy || stale}
          >
            <PencilLine size={15} /> Edit copy
          </button>
        )}
      </div>
      <div
        className="copy-scroll"
        ref={scroller}
        tabIndex={editing ? -1 : 0}
        role="region"
        aria-label="Copy to share"
      >
        {choosing && comparison ? (
          <SelectUpdates set={comparison} selected={selected} change={choose} />
        ) : editing ? (
          <div className="copy-editor">
            <label>
              Title
              <input
                maxLength={titleLimit}
                value={edited.title}
                onChange={(e) => change({ ...edited, title: e.target.value })}
                disabled={busy}
              />
            </label>
            <label>
              {tex ? 'LaTeX' : 'Markdown'}
              <textarea
                aria-label="Copy source"
                spellCheck={false}
                value={edited.markdown}
                onChange={(e) => change({ ...edited, markdown: e.target.value })}
                disabled={busy}
              />
            </label>
            {(draft.cover || cover) && (
              <label className="copy-art-option">
                <input
                  type="checkbox"
                  checked={!!edited.cover}
                  onChange={(e) =>
                    change({
                      ...edited,
                      cover: e.target.checked ? draft.cover || cover : undefined,
                      coverY: e.target.checked
                        ? draft.cover
                          ? draft.coverY
                          : original.coverY
                        : undefined,
                    })
                  }
                  disabled={busy}
                />
                Include this cover
              </label>
            )}
          </div>
        ) : (
          <article className="copy-print">
            {draft.cover && (
              <div className="copy-landscape">
                <Artwork id={draft.cover} y={draft.coverY} />
              </div>
            )}
            <div className="copy-reading">
              <h4>{draft.title.trim() || 'Untitled'}</h4>
              <DraftPage
                text={draft.markdown}
                tex={tex}
                source={sourceRecommended(draft.markdown)}
              />
            </div>
          </article>
        )}
      </div>
      <div className="copy-caption" aria-live="polite">
        {choosing ? (
          <p>
            {selected.size
              ? selected.size + (selected.size === 1 ? ' change selected.' : ' changes selected.')
              : 'No changes selected.'}{' '}
            You can edit the copy in the next step.
          </p>
        ) : (
          <>
            {omitted.length > 0 && (!published || manual) && (
              <span>
                <Check size={14} /> Removed {new Intl.ListFormat('en').format(omitted)} from the
                draft.
              </span>
            )}
            <p>
              {editing
                ? 'Only this copy changes. Your private note stays as it is.'
                : unchanged
                  ? 'This copy matches the published page.'
                  : 'Web addresses and tags are shared. Check the source in Edit copy.'}
            </p>
          </>
        )}
      </div>
      {(problem || error) && <Feedback>{problem || error}</Feedback>}
      <div className="copy-commit">
        <span>
          {team ? <Users size={15} /> : <Globe2 size={15} />}
          {team ? (
            <span>
              Everyone in <strong>{destination.name}</strong> can edit
            </span>
          ) : (
            <span>Anyone with the link can read</span>
          )}
        </span>
        {stage !== 'preview' ? (
          <button
            type="button"
            className="button primary"
            disabled={busy || stale || (editing && !!problem)}
            onClick={review}
          >
            Review copy <ArrowRight />
          </button>
        ) : (
          <button
            type="button"
            className="button primary"
            disabled={busy || !!problem || unchanged}
            onClick={() => submit(draft)}
          >
            {busy ? 'Saving…' : action}
          </button>
        )}
      </div>
    </section>
  )
}
