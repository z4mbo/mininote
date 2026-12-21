import { useRef, useState } from 'react'
import { ArrowUpRight, Check, ChevronDown, Copy } from 'lucide-react'
import { chatApps } from './providers'
import { external } from '../ui'
import { message } from '../core/store'
import './handoff.css'

type Props = {
  prompt: string
  chat?: (typeof chatApps)[number]
  instruction: string
  finish: (reply: string) => void
}

function Letter({ closed }: { closed: boolean }) {
  return (
    <svg viewBox="0 0 96 87" className={'letter' + (closed ? ' sealed' : '')} aria-hidden="true">
      <path d="M7 39 48 10l41 29v40H7Z" fill="var(--line)" stroke="var(--faint)" />
      <g className="letter-sheet">
        <path d="M15 5h66v63H15z" fill="var(--canvas)" stroke="var(--border)" />
        <path d="M23 18h27m-27 6h21m-21 6h34m-34 6h31" fill="none" stroke="var(--faint)" />
        <circle cx="69" cy="18" r="6.8" fill="var(--accent)" />
      </g>
      <g fill="var(--sidebar)" stroke="var(--faint)" strokeWidth=".95" strokeLinejoin="round">
        <path d="M7 39l41 23 41-23v40H7z" />
        <path d="M7 79l41-24 41 24" />
      </g>
      <g className="flap">
        <path d="M7 39h82L48 65Z" fill="var(--paper)" stroke="var(--faint)" />
        <circle cx="48" cy="62" r="7" fill="var(--accent)" />
        <path
          d="m45 62 2 2 4-4"
          fill="none"
          stroke="var(--canvas)"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      </g>
    </svg>
  )
}
export function Handoff({ prompt, instruction, chat, finish }: Props) {
  const [copied, mark] = useState(false)
  const [response, reply] = useState('')
  const [error, warn] = useState('')
  const excerpt = useRef<HTMLTextAreaElement>(null)
  const preview = useRef<HTMLDetailsElement>(null)
  const answered = !!response.trim()
  async function copy() {
    try {
      await navigator.clipboard.writeText(prompt)
      mark(true)
      warn('')
    } catch {
      if (preview.current) preview.current.open = true
      excerpt.current?.focus()
      excerpt.current?.select()
      warn('Copy the selected prompt, then paste it in your chat.')
    }
  }
  async function open(url: string) {
    try {
      await external(url)
    } catch {
      warn('Couldn’t open this app. Paste your prompt in the chat you normally use.')
    }
  }
  return (
    <div className="ai-copy form">
      <div className="letter-heading">
        <div>
          <h3>{chat ? 'Use ' + chat[0] : 'Use your chat app'}</h3>
          <p>Only what you paste goes to your chat.</p>
        </div>
        <Letter closed={copied || answered} />
      </div>
      <div className="copy-request">
        <p dir="auto">{instruction}</p>
        <details ref={preview}>
          <summary>
            <span>View prompt</span>
            <ChevronDown size={13} />
            <small>{prompt.length.toLocaleString()} characters</small>
          </summary>
          <textarea
            ref={excerpt}
            className="field"
            rows={6}
            readOnly
            aria-label="Prepared prompt"
            onFocus={(e) => e.target.select()}
            value={prompt}
          />
        </details>
        <div className="copy-next">
          <button
            className={'button' + (copied || answered ? ' quiet' : ' primary')}
            onClick={copy}
            aria-label="Copy prompt"
          >
            {copied ? <Check /> : <Copy />}
            <span aria-live="polite">{copied ? 'Copied' : 'Copy prompt'}</span>
          </button>
          {chat && (
            <button className="open-chat" type="button" onClick={() => void open(chat[1])}>
              Open {chat[0]} <ArrowUpRight size={14} />
            </button>
          )}
        </div>
        {!chat && (
          <div className="chat-apps">
            {chatApps.map(([name, url]) => (
              <button key={name} onClick={() => void open(url)}>
                {name}
                <ArrowUpRight size={13} />
              </button>
            ))}
          </div>
        )}
      </div>
      <label>
        <span className="chat-reply">Bring the reply back</span>
        <textarea
          aria-label="Chat reply"
          rows={5}
          value={response}
          dir="auto"
          onChange={(e) => {
            reply(e.target.value)
            warn('')
          }}
          className="field"
          placeholder="Paste the full reply for review…"
        />
      </label>
      {error && (
        <p role="alert" className="danger">
          {error}
        </p>
      )}
      <button
        className="button primary"
        disabled={!answered}
        onClick={() => {
          try {
            warn('')
            finish(response)
          } catch (e) {
            warn(message(e))
          }
        }}
      >
        <Check />
        Review reply
      </button>
    </div>
  )
}
