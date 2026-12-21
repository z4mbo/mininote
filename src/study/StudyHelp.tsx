import { useEffect, useRef, useState } from 'react'
import { ArrowRight, ArrowUpRight, Check, ChevronDown, Copy, FilePlus2, Square } from 'lucide-react'
import { Artwork } from '../workspace/Covers'
import { Waitlist } from '../Waitlist'
import { Dialog } from '../ui'
import { Ink } from '../ai/Ink'
import { complete, currentConnection, providers } from '../ai/providers'
import { ConnectionDialog } from '../ai/ConnectionDialog'
import { findEvidence, visibleText, readingWindow, type Evidence } from '../ai/evidence'
import { taskPrompt } from '../ai/tasks'
import { wikiPath } from '../core/links'
import { message } from '../core/store'
import { title } from '../core/paths'
import type { Note } from '../core/model'
import type { WorkspaceActions } from '../workspace/types'
import { StudyText } from './StudyText'
import type { Prompt } from './planner'
import '../ai/assistant.css'
import './help.css'

const prompts = {
  Explain:
    'Explain why the recorded answer follows, in plain language. Address a mistaken choice gently if present. If the answer could be wrong or there is not enough information, say so.',
  Example:
    'Give one concrete example of this idea and explain how it works. Be clear about invented examples.',
  Memorize:
    'Give me one short, vivid mnemonic for the answer. Separate the memory aid from factual content.',
}
type Mode = keyof typeof prompts
type Props = Pick<WorkspaceActions, 'book' | 'open'> & {
  item: Prompt
  sources: Note[]
  choice?: number
  set: Note
  close: () => void
}

function Reading({
  sources,
  close,
  explain,
  open,
  match,
}: {
  match?: Evidence
  sources: Note[]
  close: () => void
  explain: () => void
  open: Props['open']
}) {
  const [chosen, choose] = useState<number>()
  const i =
    chosen ??
    Math.max(
      0,
      sources.findIndex((n) => n.id === match?.note.id),
    )
  const source = sources[i] ?? sources[0]
  const point = useRef<HTMLElement>(null)
  const [more, expand] = useState(false)
  const windowed = source === match?.note && !more ? readingWindow(match) : undefined
  useEffect(() => {
    const target = point.current
    if (!target || !target.parentElement) return
    const box = target.closest('.reading-content')
    const frame = requestAnimationFrame(() => {
      if (box && target.getBoundingClientRect().bottom > box.getBoundingClientRect().bottom - 12)
        box.scrollTop += target.getBoundingClientRect().top - box.getBoundingClientRect().top - 50
    })
    return () => cancelAnimationFrame(frame)
  }, [match, i, more])
  if (!source) return null
  const cover = source.cover
  return (
    <Dialog title="Source note" close={close} className="study-reading">
      {sources.length > 1 && (
        <select
          aria-label="Source note"
          onChange={(e) => {
            expand(false)
            choose(Number(e.target.value))
          }}
          value={i}
        >
          {sources.map((s, k) => (
            <option key={s.id} value={k}>
              {title(s.path)}
            </option>
          ))}
        </select>
      )}
      <div className="reading-content" key={source.id} tabIndex={0}>
        {cover && (
          <div className="reading-print">
            <Artwork id={cover} thumb y={source.coverY} />
          </div>
        )}
        <h3>{title(source.path)}</h3>
        {windowed ? (
          <>
            <p>
              {windowed.before}
              <mark ref={point}>{windowed.fragment}</mark>
              {windowed.after}
            </p>
            {(windowed.before.startsWith('…') || windowed.after.endsWith('…')) && (
              <button className="help-link" onClick={() => expand(true)}>
                Read the whole note
              </button>
            )}
          </>
        ) : (
          <p>{visibleText(source) || 'No readable text in this note.'}</p>
        )}
      </div>
      <div className="study-help-footer">
        <button className="help-link" onClick={() => open(source.id)}>
          Open note <ArrowUpRight size={14} />
        </button>
        <button className="help-link" onClick={explain}>
          <Ink /> Ask AI
        </button>
      </div>
    </Dialog>
  )
}

export function StudyHelp(props: Props & { showSource: boolean }) {
  const { item, choice, set, book, sources, close } = props
  const [reading, read] = useState(props.showSource)
  const [settings, configure] = useState(false)
  const [access, join] = useState(false)
  const [config, connect] = useState(currentConnection)
  const [mode, pick] = useState<Mode>('Explain')
  const [fragment, setFragment] = useState<Evidence>()
  const [include, toggle] = useState(false)
  const [reply, respond] = useState('')
  const [saved, save] = useState('')
  const [error, warn] = useState('')
  const [busy, working] = useState(false)
  const [paste, setPaste] = useState('')
  const [manual, handOff] = useState(false)
  const [copied, confirm] = useState(false)
  const stop = useRef<AbortController | null>(null)
  const { card } = item
  const { question } = card
  const answer = 'answer' in card ? card.answer : card.choices[card.correct]
  const mistake =
    'choices' in card && choice !== undefined && choice !== card.correct ? card.choices[choice] : ''
  const excerpt =
    include &&
    fragment &&
    sources.some((n) => n.id === fragment.note.id && n.text === fragment.note.text)
      ? fragment.excerpt
      : undefined
  const provider = config && providers[config.provider]
  useEffect(() => {
    return () => {
      stop.current?.abort()
    }
  }, [])
  useEffect(() => {
    const controller = new AbortController()
    setFragment(undefined)
    toggle(false)
    if (sources.length) {
      void findEvidence(sources, question + ' ' + answer, controller.signal)
        .then((result) => {
          if (!controller.signal.aborted && result[0]) setFragment(result[0])
        })
        .catch(() => {})
    }
    return () => controller.abort()
  }, [sources, question, answer])
  const prompt = taskPrompt(
    'ask',
    JSON.stringify({ question, answer, mistake: mistake || undefined, excerpt }),
    prompts[mode] +
      ' Use at most 110 words. Plain text, with $...$ for inline equations. Do not include headings, images or links.',
  )
  const manualMode = config?.provider === 'chat'
  function accept(text: string) {
    const value = text.trim()
    if (!value) throw Error('The reply is empty. Try another request.')
    if (value.length > 16000) throw Error('Use a response shorter than 16,000 characters.')
    respond(value)
    save('')
    handOff(false)
    warn('')
  }
  async function ask() {
    if (!config) {
      configure(true)
      return
    }
    if (busy || stop.current) return
    warn('')
    if (manualMode) {
      handOff(true)
      confirm(false)
      try {
        await navigator.clipboard.writeText(prompt)
        confirm(true)
      } catch {
        warn('Select and copy the prompt below.')
      }
      return
    }
    const controller = new AbortController()
    stop.current = controller
    const timeout = setTimeout(() => controller.abort('timeout'), 120000)
    working(true)
    try {
      const text = await complete(config, prompt, controller.signal)
      if (!controller.signal.aborted) accept(text)
    } catch (e) {
      if (!controller.signal.aborted) warn(message(e))
    } finally {
      clearTimeout(timeout)
      if (controller.signal.reason === 'timeout') warn('That took too long. Try again.')
      stop.current = null
      working(false)
    }
  }
  function saveNote() {
    if (saved || !reply) return
    try {
      const origin = book.state().notes.find((n) => n.id === set.id && !n.trashed)
      if (!origin || origin.text !== set.text)
        throw Error('The set has changed. Open the updated question to save a note.')
      const refs = [origin, ...(excerpt && fragment ? [fragment.note] : [])]
      const links = refs.map((n) => '[[/' + wikiPath(n.path) + ']]').join(' · ')
      const name = question.trim().slice(0, 89).replace(/\s+/g, ' ')
      const text =
        'From ' +
        links +
        '\n\n## ' +
        question +
        '\n\n' +
        answer +
        '\n\n## ' +
        (mode === 'Memorize' ? 'Memory aid' : mode === 'Explain' ? 'Explanation' : 'Example') +
        '\n\n' +
        reply +
        '\n'
      save(book.create('Study', name + ' · Study note.md', text))
    } catch (e) {
      warn(message(e))
    }
  }
  if (reading && sources.length)
    return <Reading {...props} match={fragment} explain={() => read(false)} />
  if (settings)
    return (
      <ConnectionDialog
        close={() => configure(false)}
        updated={connect}
        join={() => {
          configure(false)
          join(true)
        }}
      />
    )
  if (access) return <Waitlist interest="ai" close={() => join(false)} />
  return (
    <Dialog title="Study with AI" close={close} className="study-help">
      <div className="help-question">
        <h3>
          <StudyText text={question} />
        </h3>
        <p>
          <StudyText text={answer} />
        </p>
        {mistake && (
          <p className="help-mistake">
            You chose <StudyText text={mistake} />
          </p>
        )}
      </div>
      {!reply && !manual && (
        <>
          <div className="help-modes">
            {(Object.keys(prompts) as Mode[]).map((k) => (
              <button key={k} disabled={busy} onClick={() => pick(k)} aria-pressed={mode === k}>
                {k}
              </button>
            ))}
          </div>
          {fragment && (
            <div className="help-passage">
              <label>
                <input
                  type="checkbox"
                  checked={include}
                  disabled={busy}
                  onChange={(e) => toggle(e.target.checked)}
                />
                <Check aria-hidden="true" size={14} />
                Include passage
              </label>
              <button className="help-link" disabled={busy} onClick={() => read(true)}>
                {title(fragment.note.path)} <ArrowUpRight size={14} />
              </button>
              <p>{fragment.excerpt}</p>
            </div>
          )}
          <details className="help-prompt">
            <summary>
              {config
                ? manualMode
                  ? 'Preview the prompt to copy'
                  : 'Preview what ' + provider?.name + ' will receive'
                : 'Preview the request'}{' '}
              <ChevronDown size={14} />
            </summary>
            <pre>{prompt}</pre>
          </details>
        </>
      )}
      {manual && (
        <form
          className="form"
          onSubmit={(e) => {
            e.preventDefault()
            try {
              accept(paste)
            } catch (e) {
              warn(message(e))
            }
          }}
        >
          <label>
            {copied ? 'Prompt copied. Paste it into your chat.' : 'Copy the prompt into your chat.'}
            <textarea readOnly value={prompt} onFocus={(e) => e.target.select()} />
          </label>
          <label>
            Paste the answer
            <textarea value={paste} maxLength={16000} onChange={(e) => setPaste(e.target.value)} />
          </label>
          <div className="study-help-footer">
            <button
              type="button"
              className="help-link"
              onClick={() => {
                handOff(false)
                warn('')
              }}
            >
              Back
            </button>
            <button className="button primary" disabled={!paste.trim()}>
              Read answer <ArrowRight />
            </button>
          </div>
        </form>
      )}
      {reply ? (
        <div className="help-reply">
          <div>
            <Ink />{' '}
            {mode === 'Memorize' ? 'Memory aid' : mode === 'Example' ? 'Example' : 'Explanation'}
          </div>
          <p role="status">
            <StudyText text={reply} />
          </p>
          <div className="study-help-footer">
            <button
              className="help-link"
              onClick={() => {
                respond('')
                warn('')
                setPaste('')
              }}
            >
              Ask again
            </button>
            {saved ? (
              <button className="help-link" onClick={() => props.open(saved)}>
                <Check size={16} />
                Saved in Study <ArrowUpRight size={15} />
              </button>
            ) : (
              <button className="button primary" onClick={saveNote}>
                <FilePlus2 /> Save linked note
              </button>
            )}
          </div>
        </div>
      ) : (
        !manual && (
          <div className="study-help-footer">
            {provider ? (
              <button className="help-link" disabled={busy} onClick={() => configure(true)}>
                {provider.name} <ChevronDown size={15} />
              </button>
            ) : (
              <span>Nothing sent yet</span>
            )}
            {busy ? (
              <button className="button" onClick={() => stop.current?.abort()}>
                <Square /> Stop
              </button>
            ) : (
              <button
                className="button primary"
                disabled={prompt.length > 55000}
                onClick={() => void ask()}
              >
                {manualMode ? <Copy /> : <Ink />}
                {config ? (manualMode ? 'Copy prompt' : 'Ask AI') : 'Connect AI'}
              </button>
            )}
          </div>
        )
      )}
      {prompt.length > 55000 && <p role="alert">This card is too long to send.</p>}
      {error && (
        <p role="alert" className="danger">
          {error}
        </p>
      )}
    </Dialog>
  )
}
