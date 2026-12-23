import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowUp,
  BookOpenText,
  ChevronDown,
  ChevronRight,
  FilePlus2,
  FileText,
  Layers3,
  Lightbulb,
  MessageCircle,
  Plus,
  ScanText,
  Settings2,
  Sparkles,
  SpellCheck2,
  Square,
  SquareSlash,
  TextSelect,
  Waypoints,
  X,
  type LucideIcon,
} from 'lucide-react'
import type { Note } from '../core/model'
import { TemplateChoice } from './TemplateChoice'
import { instructionsFor, readFields, type Form } from './pattern'
import { title, isTex } from '../core/paths'
import { message } from '../core/store'
import { Handoff } from './Handoff'
import { IconButton, Popover } from '../ui'
import { Waitlist } from '../Waitlist'
import type { WorkspaceActions } from '../workspace/types'
import { ConnectionDialog } from './ConnectionDialog'
import { literalQuote } from '../core/quotes'
import { chatApps, complete, currentConnection, providers } from './providers'
import { actions, localTerms, parseOutput, taskPrompt, type Task } from './tasks'
import { Recall } from './Recall'
import { protect, restore, type Shield } from './shield'
import {
  modelText,
  evidenceText,
  questionPrompt,
  type Reading,
  type PassageSelection,
  type Evidence,
  type Purpose,
} from './evidence'
import { Review, type ReviewState } from './Review'
import { Ink } from './Ink'
import { Marginalia } from './Marginalia'
import { Attachments } from './Attachments'
import { intent, additionalContext } from './intent'
import { practiceFromText } from './practice'
import './assistant.css'
import './margins.css'

import type { Passage } from './passage'

type Props = WorkspaceActions & {
  passage?: Passage | null
  selectedSource?: string
  note: Note
  source: boolean
  selection: string
  highlight?: Range
  clip: () => void
  initial?: Task
  trail?: string[]
  pair?: string
  /** When it was asked for, so that asking again opens it again. */
  vaultSearch?: number
  clippings?: PassageSelection
  browseSaved: (value: PassageSelection) => void
  quiet?: boolean
  leaving?: boolean
  alone: boolean
  close: () => void
  study: (id: string) => void
  graph: () => void
  locate: (quote: string) => void
}
const icons: Record<Task, LucideIcon> = {
  ask: MessageCircle,
  scan: Waypoints,
  grammar: SpellCheck2,
  create: FilePlus2,
  flashcards: Layers3,
  quiz: Lightbulb,
}
type CopyState = {
  shield?: Shield
  passage?: Passage | null
  prompt: string
  source: Note
  sources?: Note[]
  form?: Form
  includeLinks?: boolean
  evidence?: Evidence[]
  instruction: string
  context: string
  task: Task
}
// What was written but never sent, for as long as the app is open. Never stored.
type Draft = { input: string; task?: Task; staged: string }
const drafts = new Map<string, Draft>()

export function Assistant({
  book,
  note,
  source,
  selection,
  highlight,
  passage,
  selectedSource,
  clip,
  initial,
  trail,
  pair,
  vaultSearch,
  clippings,
  browseSaved,
  notify,
  open,
  study,
  graph,
  show,
  close,
  quiet,
  leaving,
  alone,
  locate,
}: Props) {
  const [config, connect] = useState(currentConnection)
  const [settings, configure] = useState(false)
  const [recall, explore] = useState(!!vaultSearch || !!clippings)
  const [reading, showReading] = useState<Reading | undefined>(clippings?.reading)
  const [purpose, setPurpose] = useState<Purpose>(clippings?.purpose ?? 'ask')
  const [access, join] = useState(false)
  const own = !pair && !trail && !clippings && !vaultSearch
  const [draft] = useState(() => {
    const kept = own ? drafts.get(note.id) : undefined
    return !initial || kept?.task === initial ? kept : undefined
  })
  // Another way in has a field of its own. Words begun before it wait here.
  const waiting = useRef(draft ? undefined : drafts.get(note.id))
  const whole = (text: string) =>
    [waiting.current?.input ?? '', text].filter((s) => s.trim()).join('\n\n')
  const [task, pick] = useState<Task | undefined>(initial ?? draft?.task)
  const [template, setTemplate] = useState<Form>()
  const [scope, setScope] = useState<'selection' | 'note' | 'none'>(
    selection ? 'selection' : 'note',
  )
  const [given] = useState(
    pair
      ? 'What connects these two notes? Use a specific detail from each.'
      : trail
        ? 'Write a short note connecting these pages. Use details from each and end with a question I could explore next.'
        : '',
  )
  const [input, write] = useState(clippings?.reading.question ?? (given || draft?.input || ''))
  const [amount, count] = useState(5)
  const [busy, working] = useState(false)
  const [error, warn] = useState('')
  const [manual, paste] = useState<CopyState>()
  const [result, review] = useState<ReviewState>()
  const abort = useRef<AbortController | null>(null)
  const scroll = useRef<HTMLDivElement>(null)
  const field = useRef<HTMLTextAreaElement>(null)
  const staged = useRef(draft?.staged ?? '')

  // Kept at once, so another way in finds them as this one leaves.
  const spent = !!result || !!manual || input === given || reading?.question === input.trim()
  useLayoutEffect(() => {
    const left =
      input.trim() && !spent
        ? { input: whole(input), task, staged: staged.current }
        : waiting.current
    if (left) drafts.set(note.id, left)
    else drafts.delete(note.id)
  })

  useEffect(() => {
    if (
      !highlight?.startContainer.isConnected ||
      scope !== 'selection' ||
      selectedSource !== note.text ||
      result ||
      recall ||
      manual ||
      !('highlights' in CSS) ||
      typeof Highlight === 'undefined'
    )
      return
    const name = 'mininote-selection'
    CSS.highlights.set(name, new Highlight(highlight))
    return () => {
      CSS.highlights.delete(name)
    }
  }, [highlight, scope, selectedSource, note.text, result, recall, manual])

  const [extras, attach] = useState<string[]>(trail ?? (pair ? [pair] : []))
  const [picking, setPicking] = useState(false)
  const [prior, setPrior] = useState<{ question: string; answer: string }>()
  const [dismissed, dismiss] = useState(false)
  const [listed, list] = useState(false)
  // A leading slash names a command. Anything else is a question.
  const slash = !recall && !task && !prior ? /^\/([^\n]*)$/.exec(input)?.[1] : undefined
  const requested =
    !recall && !task && !dismissed && slash === undefined && input ? intent(input) : undefined
  const inferred =
    (requested === 'scan' && isTex(note.path)) ||
    (scope === 'none' && requested !== 'create') ||
    (extras.length > 0 && (requested === 'grammar' || requested === 'scan'))
      ? undefined
      : requested
  const chosen: Task = recall
    ? purpose === 'collect'
      ? 'create'
      : purpose
    : (task ?? inferred ?? 'ask')
  const form = chosen === 'create' ? template : undefined
  const practice = chosen === 'flashcards' || chosen === 'quiz'
  const multi = practice || chosen === 'ask' || chosen === 'create'
  const notes = book.state().notes
  const attached = useMemo(
    () =>
      multi
        ? extras
            .map((id) => notes.find((n) => n.id === id && !n.trashed && n.id !== note.id))
            .filter((n): n is Note => !!n)
        : [],
    [multi, extras, notes, note.id],
  )
  const primary = scope === 'selection' ? selection : scope === 'note' ? note.text : ''
  const shield = useMemo(
    () => (chosen === 'grammar' ? protect(primary, isTex(note.path)) : undefined),
    [chosen, primary, note.path],
  )
  const safePrimary = useMemo(
    () => shield?.text ?? modelText(primary, isTex(note.path)),
    [primary, shield, note.path],
  )
  const context = useMemo(
    () =>
      additionalContext(
        (pair || (trail && chosen === 'create')) && scope === 'note'
          ? 'Starting note — ' + title(note.path) + '\n' + safePrimary
          : safePrimary,
        attached.map((n) => ({ name: title(n.path), text: modelText(n.text, isTex(n.path)) })),
        multi ? prior : undefined,
      ),
    [safePrimary, attached, multi, prior, note.path, pair, trail, chosen, scope],
  )
  const p = config && providers[config.provider]
  const chat =
    config?.provider === 'chat' ? chatApps.find(([name]) => name === config.model) : undefined
  const staleForm =
    !!form?.pattern.folder &&
    !notes.some((n) => n.id === form.pattern.id && !n.trashed && n.text === form.pattern.text)
  const request = useMemo(
    () =>
      chosen === 'create'
        ? taskPrompt('create', context, input, amount, form ? instructionsFor(form) : undefined)
        : '',
    [chosen, context, input, amount, form],
  )
  function chooseForm(value?: Form) {
    setTemplate(value)
    warn('')
    if (!value) return
    pick('create')
    if (value.pattern.id === note.id) setScope('none')
    if (extras.includes(value.pattern.id)) attach(extras.filter((id) => id !== value.pattern.id))
  }
  // Typed into the field, so undo takes it back. Another remark's question gives
  // way to this one, and anything else the writer had begun stays above it.
  function consider(prompt: string) {
    const area = field.current!
    setScope('note')
    dismiss(true)
    area.focus({ preventScroll: true })
    const begun = area.value.endsWith(staged.current)
      ? area.value.slice(0, area.value.length - staged.current.length)
      : area.value
    const text = (begun.trim() && !/\n\s*$/.test(begun) ? '\n\n' : '') + prompt
    staged.current = prompt
    area.setSelectionRange(begun.length, area.value.length)
    if (!document.execCommand('insertText', false, text)) write(begun + text)
  }
  const local = !config && (chosen === 'scan' || practice)
  useEffect(
    () => () => {
      abort.current?.abort()
    },
    [],
  )
  // Opened again before it was gone, it starts from what is selected now.
  useEffect(() => setScope(selection ? 'selection' : 'note'), [selection])
  // Someone who has already turned a page in here is not opening it.
  const turned = useRef(false)
  useEffect(() => {
    if (leaving) return
    scroll.current?.scrollTo(0, 0)
    const area = field.current
    if (
      area &&
      // It may arrive late, when someone has already opened the note menu.
      !document.querySelector('.note-menu:not(.leaving)') &&
      (task ||
        // The first sentence of an empty note belongs on its page.
        ((turned.current || (!quiet && note.text.trim())) &&
          !matchMedia('(pointer:coarse)').matches))
    ) {
      area.focus({ preventScroll: true })
      area.setSelectionRange(area.value.length, area.value.length)
    }
  }, [task, result, manual, recall, leaving])
  // The field has gone, and focus with it. Someone writing on the page keeps it.
  useLayoutEffect(() => {
    if (
      (busy || result || manual || recall || turned.current) &&
      document.activeElement === document.body
    )
      scroll.current?.focus({ preventScroll: true })
  }, [busy, result, manual, recall, task])
  useEffect(() => {
    if (vaultSearch) explore(true)
  }, [vaultSearch])
  function choose(action?: Task) {
    // What was never sent comes along to the first page.
    const words = action ? '' : whole(spent ? '' : input)
    if (!action) waiting.current = undefined
    turned.current = true
    explore(false)
    showReading(undefined)
    setPurpose('ask')
    setTemplate(undefined)
    pick(action)
    // Nor does it lead straight back to the command just left.
    dismiss(!!words)
    setPrior(undefined)
    if (action === 'grammar' || action === 'scan') attach([])
    write(words)
    review(undefined)
    paste(undefined)
    warn('')
    if (!action || !['ask', 'create'].includes(action)) setScope(selection ? 'selection' : 'note')
  }
  function finish(data: CopyState, text: string) {
    const result = data.form ? readFields(data.form, text) : undefined
    const output = result
      ? { kind: 'create' as const, title: result.title, body: '' }
      : parseOutput(data.task, text)
    if (data.shield && output.kind === 'grammar') output.text = restore(output.text, data.shield)
    review({
      filled: result?.filled,
      links: data.sources,
      includeLinks: data.includeLinks,
      passage: data.passage,
      source: data.source,
      context: data.context,
      instruction: data.instruction,
      evidence: data.evidence,
      output,
    })
    paste(undefined)
  }
  const fromSelection = chosen === 'create' && scope === 'selection' && !!context.trim()
  const needsInstruction =
    !input.trim() &&
    (chosen === 'ask' || (chosen === 'create' && !fromSelection && !(form && context.trim())))
  async function run(offline = false) {
    if (busy || staleForm) return
    warn('')
    const instruction = input.trim()
    if (!config && !offline && !local) {
      configure(true)
      return
    }
    if (needsInstruction) {
      field.current?.focus()
      return
    }
    if (shield && !shield.prose) {
      warn('Choose a passage with prose. Code, math and protected text stay on this device.')
      return
    }
    if (chosen !== 'ask' && chosen !== 'create' && !context.trim()) {
      warn('Choose a note or selection with some text first.')
      return
    }
    const range = scope === 'selection' ? passage : undefined
    if (
      scope === 'selection' &&
      selectedSource !== note.text &&
      (chosen === 'grammar' || chosen === 'scan')
    ) {
      warn('The note changed. Select the passage again before editing it.')
      return
    }
    if (offline || local) {
      const hint = inferred ? '' : instruction
      if (chosen === 'flashcards' || chosen === 'quiz') {
        try {
          const source = [primary, ...attached.map((n) => n.text)].join('\n\n')
          const cards = practiceFromText(chosen, source, hint, amount)
          review({ source: note, output: cards, context, instruction, local: true })
        } catch (e) {
          warn(message(e))
        }
        return
      }
      const terms = localTerms(primary, hint, book.state().notes, note)
      if (!terms.length) {
        warn('Add more text or suggest a few keywords to look for.')
        return
      }
      review({
        source: note,
        passage: range,
        output: { kind: 'scan', terms },
        context,
        instruction,
        local: true,
      })
      return
    }
    const data = {
      task: chosen,
      passage: range,
      instruction,
      shield,
      context: shield ? primary : context,
      source: note,
      form,
      includeLinks: !!trail,
      sources: chosen === 'create' ? [...(scope === 'none' ? [] : [note]), ...attached] : undefined,
      prompt: request || taskPrompt(chosen, context, instruction, amount),
    }
    await send(data)
  }
  async function collect(action: Purpose, items: Evidence[], offline: boolean) {
    if (!reading || !items.length || busy) return
    warn('')
    const instruction = reading.question
    const context = evidenceText(items)
    const source = items[0].note
    const base = { instruction, context, source, evidence: items }
    if (action === 'collect') {
      review({
        ...base,
        local: true,
        output: {
          kind: 'create',
          title: instruction,
          body: items.map((e, i) => literalQuote(e.excerpt) + ' [' + (i + 1) + ']').join('\n\n'),
        },
      })
      return
    }
    if (offline && action !== 'ask') {
      try {
        const cards = practiceFromText(action, items.map((e) => e.excerpt).join('\n\n'), '', amount)
        review({ ...base, local: true, output: cards })
      } catch (e) {
        warn(message(e))
      }
      return
    }
    await send({
      ...base,
      task: action,
      prompt:
        action === 'ask'
          ? questionPrompt(instruction, items)
          : taskPrompt(action, context, instruction, amount),
    })
  }
  async function send(data: CopyState) {
    if (!config) {
      configure(true)
      return
    }
    if (data.prompt.length > 55000) {
      warn('Select a shorter passage, up to 50,000 characters.')
      return
    }
    if (config.provider === 'chat') {
      paste(data)
      return
    }
    const controller = new AbortController()
    abort.current = controller
    const timeout = setTimeout(() => controller.abort('timeout'), 120000)
    working(true)
    try {
      const answer = await complete(config, data.prompt, controller.signal)
      if (!controller.signal.aborted) finish(data, answer)
    } catch (e) {
      if (!controller.signal.aborted) warn(message(e))
    } finally {
      if (controller.signal.reason === 'timeout')
        warn('The model took too long. Try a shorter passage.')
      clearTimeout(timeout)
      if (abort.current === controller) {
        working(false)
        abort.current = null
      }
    }
  }
  function cancel() {
    abort.current?.abort()
    abort.current = null
    working(false)
    // The button just pressed is gone.
    requestAnimationFrame(() => field.current?.focus({ preventScroll: true }))
  }
  const action = actions[chosen]
  const commands: { key: Task | 'vault'; icon: LucideIcon; name: string; hint: string }[] = [
    {
      key: 'vault',
      icon: BookOpenText,
      name: 'Ask your vault',
      hint: 'Choose passages from across your notes',
    },
    ...(Object.keys(actions) as Task[])
      .filter((key) => key !== 'ask' && !(isTex(note.path) && key === 'scan'))
      .map((key) => ({ key, icon: icons[key], ...actions[key] })),
  ]
  // "/quiz about effects" names a command, then says what to do with it.
  const asked = (slash ?? '').trim().split(/\s+/)
  const named = (words: number) => {
    const name = asked.slice(0, words).join(' ').toLowerCase()
    if (words < asked.length && name.length < 3) return []
    return commands.filter((c) => c.name.toLowerCase().includes(name))
  }
  let size = asked.length
  while (size > 1 && !named(size).length) size--
  const matches = named(size)
  const rest = asked.slice(matches.length ? size : 0).join(' ')
  const menu = !task && !prior && !recall && (listed || slash !== undefined)
  // In a very short window the list opens above the visible part, and typing
  // brings the caret back into view first.
  useEffect(() => {
    if (!menu) return
    const frame = requestAnimationFrame(() =>
      scroll.current?.querySelector('.ai-commands button')?.scrollIntoView({ block: 'nearest' }),
    )
    return () => cancelAnimationFrame(frame)
  }, [menu, matches.length])
  const unknown = 'No command by that name. Remove the slash to ask a question.'
  function dropMenu() {
    list(false)
    if (slash !== undefined) write(rest)
  }
  function start(key: Task | 'vault') {
    list(false)
    // What was already written becomes the instruction.
    const kept = slash === undefined ? input : rest
    if (key === 'vault') {
      explore(true)
      warn('')
      scroll.current?.scrollTo(0, 0)
    } else choose(key)
    write(kept)
  }
  const choices = (rows: typeof commands, current?: boolean) =>
    rows.map(({ key, icon: Icon, name, hint }, i) => (
      <button
        key={key}
        type="button"
        title={hint}
        className={current && i === 0 ? 'current' : undefined}
        onClick={() => start(key)}
      >
        <Icon size={17} />
        <span>
          <b>{name}</b>
          <small>{hint}</small>
        </span>
        <ChevronRight size={14} />
      </button>
    ))
  // Without a connection the button opens that first, before asking for words.
  const disabled =
    busy ||
    staleForm ||
    (needsInstruction && (!!config || chosen === 'ask')) ||
    (menu && slash !== undefined)
  return (
    <div
      role={alone || recall ? 'main' : 'complementary'}
      className={'assistant' + (recall ? ' recall-mode' : '')}
      aria-label="Assistant"
      inert={leaving}
      onKeyDown={(e) => {
        const deeper = recall || result || manual
        if (deeper && e.key === 'Escape' && !busy && !document.querySelector('dialog[open]')) {
          e.preventDefault()
          e.stopPropagation()
          if (result || manual) {
            review(undefined)
            paste(undefined)
            warn('')
          } else if (reading) {
            showReading(undefined)
            warn('')
          } else choose()
        }
      }}
    >
      {(alone || recall) && (
        <h1 className="sr-only">{recall ? book.state().vault.name : title(note.path)}</h1>
      )}
      <p className="sr-only" role="status">
        {busy
          ? 'Thinking…'
          : result
            ? 'Answer ready'
            : manual
              ? 'Prompt ready'
              : !menu
                ? ''
                : !matches.length
                  ? unknown
                  : matches.length +
                    (matches.length === 1 ? ' command. ' : ' commands. ') +
                    (slash === undefined
                      ? 'Arrows to browse.'
                      : 'Enter for ' + matches[0].name + ', arrows to browse.')}
      </p>
      <div className="ai-head">
        {(recall || task || result || manual) && !busy && (
          <IconButton icon={ArrowLeft} label="All commands" onClick={() => choose()} />
        )}
        <strong role="heading" aria-level={2}>
          {recall ? book.state().vault.name + ' · Assistant' : 'Assistant'}
        </strong>
        <IconButton
          icon={Settings2}
          label="AI connection"
          disabled={busy}
          onClick={() => configure(true)}
        />
      </div>
      <div className="ai-scroll" ref={scroll} tabIndex={-1}>
        {busy ? (
          <div className="ai-busy">
            <Ink busy />
            <h3>
              {chosen === 'scan'
                ? 'Finding connections…'
                : chosen === 'grammar'
                  ? 'Reviewing your writing…'
                  : chosen === 'quiz' || chosen === 'flashcards'
                    ? 'Preparing your set…'
                    : 'Thinking…'}
            </h3>
            <button className="button quiet" onClick={cancel}>
              <Square />
              Stop
            </button>
          </div>
        ) : result ? (
          <Review
            book={book}
            review={result}
            open={open}
            study={study}
            graph={graph}
            close={close}
            notify={notify}
            followUp={(answer) => {
              choose('ask')
              setPrior({ question: result.instruction, answer })
            }}
            repeat={() => {
              review(undefined)
              warn('')
            }}
          />
        ) : manual ? (
          <Handoff
            prompt={manual.prompt}
            instruction={manual.instruction || actions[manual.task].name}
            chat={chat}
            finish={(text) => finish(manual, text)}
          />
        ) : recall ? (
          <Recall
            notes={book.state().notes}
            vault={book.state().vault.name}
            provider={p?.name}
            handoff={p?.protocol === 'handoff'}
            question={input}
            type={write}
            results={reading}
            browseSaved={() => {
              if (reading) browseSaved({ reading, purpose })
            }}
            show={showReading}
            purpose={purpose}
            setPurpose={setPurpose}
            submit={(a, items, local) => void collect(a, items, local)}
            configure={() => configure(true)}
            open={open}
            warn={warn}
          />
        ) : (
          <>
            {!task && !inferred && !selection && !prior ? (
              <Marginalia
                book={book}
                note={note}
                open={open}
                show={show}
                ask={consider}
                locate={locate}
                source={source}
                hushed={menu}
                leaving={leaving}
              >
                <div className="ai-welcome">
                  <h3>Ask about your notes</h3>
                  <p>There is nothing to remark on in this note yet.</p>
                </div>
                <div className="ai-actions">{choices(commands)}</div>
              </Marginalia>
            ) : (
              <div className="ai-welcome" key={task}>
                <h3>
                  {prior
                    ? 'Go a little deeper'
                    : task
                      ? action.name
                      : selection
                        ? 'Work with this passage'
                        : 'Ask about your notes'}
                </h3>
                {task && (
                  <p>
                    {prior
                      ? 'Your previous question and reply are attached.'
                      : trail && task === 'create'
                        ? 'Review the draft and its source links before saving.'
                        : action.hint}
                  </p>
                )}
              </div>
            )}
            {!task && !inferred && selection && !prior && (
              <div className="ai-actions">{choices(commands)}</div>
            )}
            <form
              className="ai-form"
              onKeyDown={(e) => {
                const target = e.target as HTMLElement
                if (!menu || !/^Arrow(Up|Down)$/.test(e.key) || target.closest('.popover')) return
                e.preventDefault()
                const rows = e.currentTarget.querySelectorAll<HTMLElement>('.ai-commands button')
                rows[
                  e.key === 'ArrowUp' ? rows.length - 1 : slash === undefined ? 0 : 1 % rows.length
                ]?.focus()
              }}
              onSubmit={(e) => {
                e.preventDefault()
                void run()
              }}
            >
              <div className="ai-composer">
                <textarea
                  ref={field}
                  aria-label="AI instructions"
                  value={input}
                  rows={task ? 3 : 1}
                  onChange={(e) => {
                    write(e.target.value)
                    list(false)
                    if (!e.target.value) dismiss(false)
                  }}
                  maxLength={4000}
                  placeholder={
                    form && context.trim()
                      ? 'Optional instructions for these fields…'
                      : fromSelection
                        ? 'Make a note from this selection, or add instructions…'
                        : prior
                          ? 'Ask a follow-up…'
                          : task
                            ? action.placeholder
                            : 'Ask, or type / for commands…'
                  }
                  onKeyDown={(e) => {
                    // Safari ends a composition before the Enter that ended it.
                    const composing = e.nativeEvent.isComposing || e.keyCode === 229
                    if (e.key === 'Enter' && !e.shiftKey && !composing) {
                      e.preventDefault()
                      if (menu && slash !== undefined) {
                        if (matches.length) start(matches[0].key)
                      } else if (!disabled) void run()
                    }
                  }}
                />
                <div className="ai-row">
                  <div className="ai-sources">
                    <label className="ai-context">
                      {scope === 'selection' ? <TextSelect size={14} /> : <FileText size={14} />}
                      <span>
                        {scope === 'selection'
                          ? 'Selection · ' + selection.length + ' characters'
                          : scope === 'note'
                            ? title(note.path)
                            : 'No note attached'}
                      </span>
                      <ChevronDown size={12} />
                      <select
                        aria-label="AI context"
                        value={scope}
                        onChange={(e) => setScope(e.target.value as typeof scope)}
                      >
                        {selection && form?.pattern.id !== note.id && (
                          <option value="selection">Selected text</option>
                        )}
                        {form?.pattern.id !== note.id && <option value="note">Entire note</option>}
                        {['ask', 'create'].includes(chosen) && (
                          <option value="none">No note attached</option>
                        )}
                      </select>
                    </label>
                    {attached.map((n) => (
                      <button
                        type="button"
                        className="ai-context"
                        title={n.path}
                        aria-label={'Remove ' + title(n.path)}
                        key={n.id}
                        onClick={() => attach(extras.filter((id) => id !== n.id))}
                      >
                        <FileText size={13} />
                        <span>{title(n.path)}</span>
                        <X size={12} />
                      </button>
                    ))}
                    {prior && (
                      <button
                        type="button"
                        className="ai-context"
                        aria-label="Remove previous exchange"
                        onClick={() => setPrior(undefined)}
                      >
                        <MessageCircle size={13} />
                        Previous exchange
                        <X size={12} />
                      </button>
                    )}
                    {multi && (
                      <IconButton
                        size={15}
                        icon={Plus}
                        label="Attach notes"
                        onClick={() => setPicking(true)}
                      />
                    )}
                    {!task && !prior && !inferred && (
                      <IconButton
                        size={15}
                        icon={SquareSlash}
                        label="Commands"
                        aria-expanded={menu}
                        onClick={() => {
                          if (menu) dropMenu()
                          else list(true)
                        }}
                      />
                    )}
                  </div>
                  {chosen === 'ask' && (
                    <IconButton
                      className="send"
                      size={16}
                      label="Send"
                      icon={ArrowUp}
                      disabled={disabled}
                      onClick={() => void run()}
                    />
                  )}
                </div>
              </div>
              {menu && (
                <Popover className="ai-commands ai-actions" close={dropMenu}>
                  {matches.length ? choices(matches, slash !== undefined) : <p>{unknown}</p>}
                </Popover>
              )}
              {inferred && (
                <button
                  type="button"
                  className="ai-intent"
                  onClick={() => dismiss(true)}
                  title="Ask as a question instead"
                >
                  {action.name}
                  <X size={13} />
                </button>
              )}
              {chosen !== 'ask' && (
                <>
                  {chosen === 'create' && (
                    <TemplateChoice notes={notes} form={form} choose={chooseForm} />
                  )}
                  {practice && (
                    <label className="ai-count">
                      {local ? 'Maximum' : 'Number of'} {chosen === 'quiz' ? 'questions' : 'cards'}
                      <select value={amount} onChange={(e) => count(Number(e.target.value))}>
                        {[3, 5, 8, 10, 15].map((n) => (
                          <option key={n}>{n}</option>
                        ))}
                      </select>
                    </label>
                  )}
                  <button type="submit" className="button primary" disabled={disabled}>
                    {local ? <ScanText /> : <Sparkles />}
                    {local
                      ? practice
                        ? 'Create practice set'
                        : 'Find keywords'
                      : !p
                        ? 'Choose AI connection'
                        : p.protocol === 'handoff'
                          ? 'Prepare prompt'
                          : action.name}
                  </button>
                  {chosen === 'create' &&
                    scope === 'selection' &&
                    selection.trim() &&
                    !form &&
                    !attached.length &&
                    !input.trim() && (
                      <button className="ai-link clip-direct" type="button" onClick={clip}>
                        <FilePlus2 size={15} /> Save passage without AI
                      </button>
                    )}
                  {chosen === 'scan' && !busy && (
                    <button className="ai-link" type="button" onClick={() => show('discover')}>
                      Find related notes in this vault
                    </button>
                  )}
                  {(chosen === 'scan' || practice) && config && (
                    <button type="button" className="ai-link" onClick={() => void run(true)}>
                      {practice
                        ? 'Make a fill-in-the-blank set locally'
                        : 'Find keywords locally instead'}
                    </button>
                  )}
                </>
              )}
            </form>
            {form ? (
              <details className="context-preview">
                <summary>
                  Review request · {form.fields.length}{' '}
                  {form.fields.length === 1 ? 'field' : 'fields'}
                </summary>
                <p>Check the field names, instructions and source text below before sending.</p>
                <pre>{request}</pre>
              </details>
            ) : (
              (task || inferred || attached.length > 0 || config || (input && !menu)) &&
              context && (
                <details className="context-preview">
                  <summary>
                    Review attached text · {context.length.toLocaleString()} characters
                  </summary>
                  {shield?.values.length ? (
                    <p>
                      Numbered marks stand for protected parts of the note. Mininote restores them
                      locally when the reply arrives.
                    </p>
                  ) : null}
                  <pre>{context}</pre>
                </details>
              )
            )}
            <div className="ai-foot">
              <button
                type="button"
                className="ai-engine"
                title="Choose an AI connection"
                onClick={() => configure(true)}
              >
                {chat ? chat[0] + ' · Copy' : p ? p.name : local ? 'On this device' : 'Connect AI'}
                <ChevronDown size={13} />
              </button>
              <p className="ai-explain">
                {local
                  ? practice
                    ? 'Practice locally by filling in missing words from your notes. Connect AI for original questions.'
                    : 'Local search uses excerpts. Connect AI to draft explanations for each idea.'
                  : p
                    ? p.protocol === 'handoff'
                      ? 'You’ll choose what to paste into your chat.'
                      : p.protocol === 'device' || config?.provider === 'ollama'
                        ? 'Requests stay on your device.'
                        : (form
                            ? 'Selected fields, attached text and instructions go to '
                            : 'Only the attached text and instructions go to ') +
                          p.name +
                          ' when you submit. Review the result before saving.'
                    : input.trim() && slash === undefined
                      ? 'Connect AI to send this. Your words stay here until you do.'
                      : task
                        ? 'Connect a model to send a request. You can review each change before saving.'
                        : 'for questions, grammar and drafts. The rest works without it.'}
              </p>
            </div>
          </>
        )}
        {error && (
          <div className="ai-error" role="alert">
            {error}
          </div>
        )}
      </div>
      {picking && (
        <Attachments
          notes={form ? notes.filter((n) => n.id !== form.pattern.id) : notes}
          current={note.id}
          linked={extras}
          attach={attach}
          close={() => setPicking(false)}
        />
      )}
      {settings && (
        <ConnectionDialog
          updated={connect}
          close={() => configure(false)}
          join={() => {
            configure(false)
            join(true)
          }}
        />
      )}
      {access && <Waitlist interest="ai" close={() => join(false)} />}
    </div>
  )
}
