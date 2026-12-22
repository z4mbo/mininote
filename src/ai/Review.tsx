import { useMemo, useState } from 'react'
import { compare, revised } from './corrections'
import { Proofread } from './Proofread'
import { Check, Copy, FilePlus2, GraduationCap, Link2 } from 'lucide-react'
import { makeNote, type Note } from '../core/model'
import { wikiPath } from '../core/links'
import { DraftHeader, DraftTools } from './DraftHeader'
import { renderFields, formOf, type Filled } from './pattern'
import { LocalFields } from './LocalFields'
import { availablePath, isTex, title } from '../core/paths'
import { Answer } from './DraftPage'
import { foldersFor } from '../core/templates'
import { ReviewCards } from '../study/ReviewCards'
import { Margins } from './Margins'
import { Branches, Terms, Connected } from './Connections'
import { citedMarkdown, type Evidence } from './evidence'
import { Citations } from './Citations'
import { message, type Notebook } from '../core/store'
import { connectionIndex, linkPlan, saveDeckPlan, safeName, type Output } from './tasks'
import { asRevision, changesSyntax, locate, type Passage } from './passage'
import type { Deck } from '../study/decks'

export type ReviewState = {
  links?: Note[]
  includeLinks?: boolean
  filled?: Filled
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
  const [edited, setDraft] = useState<string | undefined>(
    review.filled
      ? undefined
      : o.kind === 'grammar' || o.kind === 'answer'
        ? o.text
        : o.kind === 'create'
          ? o.body
          : '',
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
  const [include, addLinks] = useState(!!review.includeLinks)
  const [art, illustrate] = useState(true)
  const pattern = review.filled?.form.pattern
  const [fields, updateFields] = useState(review.filled)
  const [editingFields, openFields] = useState(false)
  const fullForm = useMemo(() => (pattern ? formOf(pattern) : undefined), [pattern])
  const empty = fullForm?.fields.filter((f) => !fields?.values[f.id]?.trim()).length ?? 0
  const refs = useMemo(
    () =>
      review.links
        ?.map((link) => notes.find((n) => n.id === link.id && !n.trashed))
        .filter((n): n is Note => !!n) ?? [],
    [review.links, notes],
  )
  const destination = useMemo(() => {
    if (o.kind !== 'create' && o.kind !== 'answer') return ''
    try {
      return availablePath(
        directory,
        safeName(name) + '.md',
        notes.filter((n) => !n.trashed).map((n) => n.path),
        '.md',
      )
    } catch {
      return ''
    }
  }, [o.kind, directory, name, notes])
  const draft = useMemo(
    () =>
      edited ??
      (fields
        ? renderFields(fields, destination ? title(destination) : safeName(name), directory)
        : ''),
    [edited, fields, destination, name, directory],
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
            {p || vault.name + ' (top level)'}
          </option>
        ))}
      </select>
    </label>
  )
  const [done, setDone] = useState<ReturnType<typeof linkPlan>>()
  const destinations = useMemo(
    () => (o.kind === 'scan' ? connectionIndex(source, notes) : undefined),
    [source, notes, o.kind],
  )
  const [terms, setTerms] = useState(() =>
    o.kind === 'scan' && destinations
      ? o.terms.map((term) => {
          const existing = destinations.lookup(term).target
          return existing ? { ...term, targetId: existing.id } : term
        })
      : [],
  )
  const [selected, setSelected] = useState(() => terms.map((_, i) => i < 4))
  const matches = useMemo(
    () => (destinations ? terms.map(destinations.lookup) : []),
    [destinations, terms],
  )
  const undecided = matches.some(
    (m, i) =>
      selected[i] &&
      (m.missing || m.ambiguous || !terms[i].title.trim() || (!m.target && !terms[i].body.trim())),
  )
  const actives = matches.map(
    (m, i) =>
      selected[i] &&
      !m.self &&
      !m.already &&
      !m.ambiguous &&
      !m.missing &&
      !!terms[i].title.trim() &&
      !!(m.target || terms[i].body.trim()),
  )
  const plan = useMemo(
    () =>
      o.kind === 'scan'
        ? linkPlan(
            source,
            notes,
            terms.filter(
              (t, i) => selected[i] && t.title.trim() && (matches[i]?.target || t.body.trim()),
            ),
            directory,
            inline,
            review.passage,
            destinations,
          )
        : null,
    [o, source, notes, terms, selected, directory, inline, review.passage, destinations, matches],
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
  const [skipped, skip] = useState(() => new Set<number>())
  const proof = useMemo(
    () => (o.kind === 'grammar' && !editing ? compare(context, draft) : null),
    [o.kind, editing, context, draft],
  )
  const accepted = useMemo(() => (proof ? revised(proof, skipped) : draft), [proof, draft, skipped])
  const candidate = useMemo(
    () =>
      exact && !editing && (!proof || proof.changes.length > skipped.size)
        ? asRevision(source.text, exact, accepted)
        : source.text,
    [exact, accepted, editing, proof, skipped, source.text],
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
  const finalDraft = sources
    ? citedMarkdown(accepted, sources)
    : include && refs.length
      ? accepted.trimEnd() + '\n\n' + refs.map((n) => '[[/' + wikiPath(n.path) + ']]').join(' · ')
      : accepted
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
        setDone(plan)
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
        if (!destination) throw Error('Choose a shorter file name or folder.')
        const created = makeNote(
          destination,
          finalDraft,
          art && pattern?.cover ? { cover: pattern.cover, coverY: pattern.coverY } : {},
        )
        book.addNotes([created])
        open(created.id)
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
      <Connected
        source={source}
        plan={done}
        open={open}
        close={close}
        graph={graph}
        notes={notes}
      />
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
  const creating = o.kind === 'create' && !sources
  const tools = creating ? (
    <DraftTools
      {...{ folders, directory, setDirectory, refs, include, addLinks, art, illustrate }}
      vault={vault.name}
      cover={pattern?.cover}
    />
  ) : null
  const disabled =
    outdated ||
    editingCard ||
    (o.kind === 'grammar' &&
      (!accepted.trim() ||
        candidate === source.text ||
        !exact ||
        changed ||
        (syntax && !approveSyntax))) ||
    (plan && (!plan.links.length || changed || undecided)) ||
    (!deck && !plan && (!draft.trim() || (saveAs && (!name.trim() || !destination))))
  return (
    <div className={'ai-review' + (plan ? ' ai-connections' : creating ? ' page-review' : '')}>
      {plan ? (
        <>
          <Branches
            source={source}
            items={terms.map((t, i) => ({
              name: t.title,
              active: actives[i],
              note: matches[i]?.target,
            }))}
            focus={focused}
          />
          <h3>Find connections</h3>
          <p>
            {review.local ? 'Found on this device.' : 'Drafts from your AI provider.'} Open a
            suggestion to review the note before you link it.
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
            <Margins terms={terms} selected={actives} focus={focused} />
          )}
          <Terms
            terms={terms}
            selected={selected}
            matches={matches}
            change={setTerms}
            select={setSelected}
            focused={focused}
            focus={focus}
          />
          {plan.links.length > 0 && (
            <p className="link-summary">
              {plan.inline > 0 ? plan.inline + ' in the text' : ''}
              {plan.appended > 0 ? (plan.inline ? ' · ' : '') + plan.appended + ' at the end' : ''}
              {plan.added.length > 0
                ? (plan.inline || plan.appended ? ' · ' : '') +
                  plan.added.length +
                  (plan.added.length === 1 ? ' new note' : ' new notes')
                : ''}
            </p>
          )}
          {undecided ? (
            <p role="status">Choose a file or finish the selected drafts before linking.</p>
          ) : (
            selected.some(Boolean) &&
            !plan.links.length && <p>No new links to add. Try different keywords.</p>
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
          <h3 className={creating ? 'sr-only' : undefined}>
            {sources
              ? review.instruction
              : o.kind === 'grammar'
                ? editing
                  ? 'Edit draft'
                  : !proof?.changes.length
                    ? 'Looks good'
                    : 'Suggested edits'
                : o.kind === 'answer'
                  ? 'Answer'
                  : 'Draft note'}
          </h3>
          {creating ? (
            <DraftHeader art={art} pattern={pattern} name={name} change={setName} />
          ) : (
            saveAs && !sources && saveFields
          )}
          {saveAs && (!destination || title(destination) !== safeName(name)) && (
            <p className="draft-blank" role="status">
              {destination
                ? 'File name · ' + title(destination) + '.md'
                : 'Use a shorter title or folder.'}
            </p>
          )}
          {editing && tools}
          {fields && edited == null && empty > 0 && (
            <button type="button" className="draft-fill" onClick={() => openFields(true)}>
              Fill {empty === 1 ? 'one blank field' : empty + ' blank fields'} by hand
            </button>
          )}
          {editingFields && fullForm && fields && review.filled && (
            <LocalFields
              form={fullForm}
              original={review.filled}
              filled={fields}
              close={() => openFields(false)}
              apply={(next) => {
                updateFields(next)
                openFields(false)
              }}
            />
          )}
          {!!review.filled && edited != null && (
            <p className="draft-blank">Your manual edits now replace the automatic fields.</p>
          )}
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
          ) : proof ? (
            <Proofread
              proof={proof}
              tex={isTex(source.path)}
              source={source.text}
              passage={changed ? null : exact}
              skipped={skipped}
              change={(next) => {
                skip(next)
                setApproveSyntax(false)
              }}
            />
          ) : sources ? (
            <Citations draft={draft} sources={sources} />
          ) : (
            <Answer text={finalDraft} controls={tools} />
          )}
          <div className="ai-tools">
            {fields && edited == null && !editing && (
              <button type="button" onClick={() => openFields(true)}>
                Edit fields
              </button>
            )}
            <button
              onClick={() => {
                if (proof) {
                  setDraft(accepted)
                  skip(new Set())
                  setApproveSyntax(false)
                }
                setEditing(!editing)
              }}
            >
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
              {plan.added.length > 0 && plan.added.length === plan.links.length
                ? 'Create and link '
                : 'Link '}
              {plan.links.length || ''} {plan.links.length === 1 ? 'note' : 'notes'}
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
