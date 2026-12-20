import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowUp,
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  FilePlus2,
  FileText,
  Layers3,
  Lightbulb,
  MessageCircle,
  ScanText,
  Settings2,
  Sparkles,
  SpellCheck2,
  Square,
  TextSelect,
  Waypoints,
  X,
  type LucideIcon,
} from 'lucide-react'
import type { Note } from '../core/model'
import { title, isTex } from '../core/paths'
import { message } from '../core/store'
import { IconButton, external, mod } from '../ui'
import { Waitlist } from '../Waitlist'
import type { WorkspaceActions } from '../workspace/types'
import { ConnectionDialog } from './ConnectionDialog'
import { chatApps, complete, currentConnection, providers } from './providers'
import { actions, localTerms, parseOutput, taskPrompt, type Task } from './tasks'
import { Review, type ReviewState } from './Review'
import { Ink } from './Ink'
import './assistant.css'

type Props = WorkspaceActions & {
  note: Note
  selection: string
  initial?: Task
  close: () => void
  study: (id: string) => void
  graph: () => void
}
const icons: Record<Task, LucideIcon> = {
  ask: MessageCircle,
  scan: Waypoints,
  grammar: SpellCheck2,
  create: FilePlus2,
  flashcards: Layers3,
  quiz: Lightbulb,
}
type CopyState = { prompt: string; source: Note; instruction: string; context: string; task: Task }
export function Assistant({
  book,
  note,
  selection,
  initial,
  notify,
  open,
  study,
  graph,
  close,
}: Props) {
  const [config, connect] = useState(currentConnection)
  const [settings, configure] = useState(false)
  const [access, join] = useState(false)
  const [task, pick] = useState<Task | undefined>(initial)
  const [scope, setScope] = useState<'selection' | 'note' | 'none'>(
    selection ? 'selection' : 'note',
  )
  const [input, write] = useState('')
  const [amount, count] = useState(5)
  const [busy, working] = useState(false)
  const [error, warn] = useState('')
  const [manual, paste] = useState<CopyState>()
  const [response, reply] = useState('')
  const [result, review] = useState<ReviewState>()
  const abort = useRef<AbortController | null>(null)
  const scroll = useRef<HTMLDivElement>(null)
  const field = useRef<HTMLTextAreaElement>(null)
  const chosen = task ?? 'ask'
  const context = scope === 'selection' ? selection : scope === 'note' ? note.text : ''
  const p = config && providers[config.provider]
  const local = !config && task === 'scan'
  useEffect(
    () => () => {
      abort.current?.abort()
    },
    [],
  )
  useEffect(() => {
    scroll.current?.scrollTo(0, 0)
    if (!result && !manual && (!matchMedia('(pointer:coarse)').matches || task))
      field.current?.focus({ preventScroll: true })
  }, [task, result, manual])
  function choose(action?: Task) {
    pick(action)
    write('')
    review(undefined)
    paste(undefined)
    reply('')
    warn('')
    if (!action || !['ask', 'create'].includes(action)) setScope(selection ? 'selection' : 'note')
  }
  async function copyPrompt(value: string) {
    try {
      await navigator.clipboard.writeText(value)
      notify('Prompt copied')
    } catch {
      warn('Copy the text from “View prompt” below.')
    }
  }
  function finish(data: CopyState, text: string) {
    const output = parseOutput(data.task, text)
    review({ source: data.source, context: data.context, instruction: data.instruction, output })
    paste(undefined)
    reply('')
  }
  async function run(offline = false) {
    if (busy) return
    warn('')
    const instruction = input.trim()
    if ((chosen === 'ask' || chosen === 'create') && !instruction) {
      field.current?.focus()
      return
    }
    if (chosen !== 'ask' && chosen !== 'create' && !context.trim()) {
      warn('Choose a note or selection with some text first.')
      return
    }
    if (offline || local) {
      const terms = localTerms(context, instruction)
      if (!terms.length) {
        warn('Add more text or suggest a few keywords to look for.')
        return
      }
      review({ source: note, output: { kind: 'scan', terms }, context, instruction, local: true })
      return
    }
    if (!config) {
      configure(true)
      return
    }
    const data = {
      task: chosen,
      instruction,
      context,
      source: note,
      prompt: taskPrompt(chosen, context, instruction, amount),
    }
    if (data.prompt.length > 55000) {
      warn('Select a shorter passage, up to 50,000 characters.')
      return
    }
    if (config.provider === 'chat') {
      paste(data)
      await copyPrompt(data.prompt)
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
  }
  const action = actions[chosen]
  const disabled = busy || ((chosen === 'ask' || chosen === 'create') && !input.trim())
  return (
    <aside className="assistant" aria-label="Mininote AI">
      <div className="ai-head">
        {(task || result || manual) && !busy ? (
          <IconButton icon={ArrowLeft} label="All AI actions" onClick={() => choose()} />
        ) : (
          <Sparkles size={16} />
        )}
        <strong>Mininote AI</strong>
        <IconButton
          icon={Settings2}
          label="AI connection"
          disabled={busy}
          onClick={() => configure(true)}
        />
        <IconButton icon={X} label="Close AI" onClick={close} />
      </div>
      <div className="ai-scroll" ref={scroll}>
        {busy ? (
          <div className="ai-busy" role="status">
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
            repeat={() => {
              review(undefined)
              warn('')
            }}
          />
        ) : manual ? (
          <div className="ai-copy form">
            <h3>Use your chat app</h3>
            <p>
              Paste the prepared prompt into your chat. Bring the full reply back here to preview
              the result.
            </p>
            <details>
              <summary>View prompt</summary>
              <textarea
                className="field"
                rows={6}
                readOnly
                aria-label="Prepared prompt"
                onFocus={(e) => e.target.select()}
                value={manual.prompt}
              />
            </details>
            <button className="button" onClick={() => copyPrompt(manual.prompt)}>
              <Copy />
              Copy prompt
            </button>
            <div className="chat-apps">
              {chatApps.map(([name, url]) => (
                <button key={name} onClick={() => void external(url)}>
                  {name}
                  <ArrowUpRight size={13} />
                </button>
              ))}
            </div>
            <label>
              Reply
              <textarea
                aria-label="Chat reply"
                rows={6}
                value={response}
                onChange={(e) => reply(e.target.value)}
                className="field"
                placeholder="Paste the reply…"
              />
            </label>
            <button
              className="button primary"
              disabled={!response.trim()}
              onClick={() => {
                try {
                  warn('')
                  finish(manual, response)
                } catch (e) {
                  warn(message(e))
                }
              }}
            >
              <Check />
              Review reply
            </button>
          </div>
        ) : (
          <>
            <div className="ai-welcome" key={chosen}>
              <Ink />
              <h3>{task ? action.name : 'What’s on your mind?'}</h3>
              <p>
                {task
                  ? action.hint
                  : selection
                    ? 'Work with your selection or the whole note.'
                    : 'Ask about this note, or start with an action.'}
              </p>
            </div>
            <form
              className="ai-form"
              onSubmit={(e) => {
                e.preventDefault()
                void run()
              }}
            >
              <div className="ai-composer">
                <div className="ai-row">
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
                      {selection && <option value="selection">Selected text</option>}
                      <option value="note">Entire note</option>
                      {['ask', 'create'].includes(chosen) && (
                        <option value="none">No note attached</option>
                      )}
                    </select>
                  </label>
                </div>
                <textarea
                  ref={field}
                  aria-label="AI instructions"
                  value={input}
                  rows={3}
                  onChange={(e) => write(e.target.value)}
                  maxLength={4000}
                  placeholder={task ? action.placeholder : 'Ask anything…'}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault()
                      if (!disabled) void run()
                    }
                  }}
                />
                <div className="ai-row">
                  <button
                    type="button"
                    className="ai-engine"
                    title="Choose an AI connection"
                    onClick={() => configure(true)}
                  >
                    {p ? p.name : local ? 'On this device' : 'Connect AI'}
                    <ChevronDown size={13} />
                  </button>
                  {(!task || chosen === 'ask') && (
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
              {task && task !== 'ask' && (
                <>
                  {(task === 'flashcards' || task === 'quiz') && (
                    <label className="ai-count">
                      Number of {task === 'quiz' ? 'questions' : 'cards'}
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
                      ? 'Find keywords'
                      : !p
                        ? 'Choose AI connection'
                        : p.protocol === 'handoff'
                          ? 'Prepare prompt'
                          : action.name}
                  </button>
                  {task === 'scan' && config && (
                    <button type="button" className="ai-link" onClick={() => void run(true)}>
                      Find keywords locally instead
                    </button>
                  )}
                </>
              )}
            </form>
            {!task && (
              <div className="ai-actions">
                {(Object.keys(actions) as Task[])
                  .filter((key) => key !== 'ask' && !(isTex(note.path) && key === 'scan'))
                  .map((key) => {
                    const Icon = icons[key]
                    return (
                      <button
                        key={key}
                        type="button"
                        title={actions[key].hint}
                        onClick={() => choose(key)}
                      >
                        <Icon size={17} />
                        <span>{actions[key].name}</span>
                        <ChevronRight size={14} />
                      </button>
                    )
                  })}
              </div>
            )}
            {task && context && (
              <details className="context-preview">
                <summary>
                  Review attached text · {context.length.toLocaleString()} characters
                </summary>
                <pre>{context}</pre>
              </details>
            )}
            <p className="ai-explain">
              {local
                ? 'Local search finds keywords and creates drafts from excerpts. Connect AI to generate new explanations.'
                : p
                  ? p.protocol === 'handoff'
                    ? 'You’ll choose what to paste into your chat.'
                    : p.protocol === 'device' || config?.provider === 'ollama'
                      ? 'Requests stay on your device.'
                      : 'Only the attached text and instructions go to ' +
                        p.name +
                        ' when you submit. Review the result before saving.'
                  : 'Choose an AI provider or try Find connections locally. Nothing is sent automatically.'}
            </p>
          </>
        )}
        {error && (
          <div className="ai-error" role="alert">
            {error}
          </div>
        )}
      </div>
      {!result && !busy && !manual && (
        <div className="ai-footer">
          <span>Toggle assistant</span>
          <kbd>{mod}J</kbd>
        </div>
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
    </aside>
  )
}
