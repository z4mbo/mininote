import { useEffect, useRef, useState } from 'react'
import {
  ArrowUpRight,
  Check,
  Eye,
  EyeOff,
  KeyRound,
  LoaderCircle,
  LockKeyhole,
  Unplug,
} from 'lucide-react'
import { Dialog, IconButton, external } from '../ui'
import { desktop } from '../core/disk'
import {
  currentConnection,
  providers,
  setConnection,
  type Connection,
  type ProviderId,
} from './providers'

export function ConnectionDialog({
  close,
  updated,
  join,
}: {
  close: () => void
  updated: (c?: Connection) => void
  join: () => void
}) {
  const before = currentConnection()
  const [id, select] = useState<ProviderId>(before?.provider ?? (desktop ? 'codex' : 'openai'))
  const provider = providers[id]
  const [key, setKey] = useState(before?.key ?? '')
  const [model, setModel] = useState(before?.model ?? provider.model)
  const [visible, reveal] = useState(false)
  const [checking, setChecking] = useState(false)
  const [error, setError] = useState('')
  const active = useRef(true)
  useEffect(() => {
    active.current = true
    return () => {
      active.current = false
    }
  }, [])
  const api = !provider.noKey
  async function connect() {
    if (checking) return
    setError('')
    if (id === 'codex') {
      setChecking(true)
      try {
        const { invoke } = await import('@tauri-apps/api/core')
        await invoke('check_codex')
      } catch (e) {
        if (active.current)
          setError(
            typeof e === 'string'
              ? e
              : 'Unable to reach Codex. Sign in with the Codex CLI and try again.',
          )
        return
      } finally {
        if (active.current) setChecking(false)
      }
    }
    if (active.current) save({ provider: id, key: api ? key.trim() : '', model: model.trim() })
  }
  function save(config?: Connection) {
    setConnection(config)
    updated(config)
    close()
  }
  return (
    <Dialog title="AI connection" close={close} className="ai-settings">
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault()
          void connect()
        }}
      >
        <label>
          Use
          <select
            data-focus
            disabled={checking}
            value={id}
            onChange={(e) => {
              const next = e.target.value as ProviderId
              setError('')
              select(next)
              setKey(next === before?.provider ? before.key : '')
              setModel(next === before?.provider ? before.model : providers[next].model)
              reveal(false)
            }}
          >
            <optgroup label="Provider API keys">
              {(Object.keys(providers) as ProviderId[])
                .filter((key) => !providers[key].noKey)
                .map((key) => (
                  <option key={key} value={key}>
                    {providers[key].name}
                  </option>
                ))}
            </optgroup>
            <optgroup label="Subscriptions">
              <option value="codex" disabled={!desktop}>
                ChatGPT via Codex{desktop ? '' : ' · desktop only'}
              </option>
              <option value="chat">My chat app · copy and paste</option>
            </optgroup>
            <optgroup label="On this device">
              <option value="ollama">Ollama</option>
              <option value="device">Browser AI</option>
            </optgroup>
          </select>
        </label>
        {api && (
          <>
            <label>
              API key
              <span className="key-entry">
                <KeyRound size={15} />
                <input
                  aria-label="API key"
                  required
                  value={key}
                  type={visible ? 'text' : 'password'}
                  placeholder="Paste a personal key"
                  autoComplete="off"
                  spellCheck={false}
                  onChange={(e) => setKey(e.target.value)}
                />
                <IconButton
                  icon={visible ? EyeOff : Eye}
                  size={16}
                  label={visible ? 'Hide API key' : 'Reveal API key'}
                  onClick={() => reveal(!visible)}
                />
              </span>
            </label>
            <button
              type="button"
              className="ai-link"
              onClick={() => void external(provider.console!)}
            >
              Open {provider.name} console <ArrowUpRight size={13} />
            </button>
          </>
        )}
        {(api || id === 'ollama') && (
          <label>
            Model
            <input
              aria-label="Model"
              required
              value={model}
              placeholder={provider.model}
              spellCheck={false}
              maxLength={160}
              onChange={(e) => setModel(e.target.value)}
            />
          </label>
        )}
        <div className="ai-privacy">
          <LockKeyhole size={15} />
          <p>
            {api
              ? 'The key stays in memory until you disconnect or reload. Your requests go directly to the provider and can use paid API credits.'
              : id === 'codex'
                ? 'Uses the Codex app server signed in to ChatGPT on this computer. Each request counts toward your plan. Run codex login first.'
                : id === 'chat'
                  ? 'Copy a prepared prompt into your existing chat, then paste the reply here for review. You control what leaves your device.'
                  : id === 'ollama'
                    ? 'Connects to Ollama at 127.0.0.1 on port 11434. Choose an installed model. The desktop app works without browser origin changes.'
                    : 'Uses an installed browser language model. Availability depends on your device and browser.'}
          </p>
        </div>
        {error && (
          <p role="alert" className="danger">
            {error}
          </p>
        )}
        <div className="form-end">
          {before && (
            <button type="button" className="button quiet" onClick={() => save()}>
              <Unplug />
              Disconnect
            </button>
          )}
          <button
            className="button primary"
            disabled={checking || (api && !key.trim()) || !model.trim()}
          >
            {checking ? (
              <>
                <LoaderCircle className="spinning" />
                Checking Codex…
              </>
            ) : (
              <>
                <Check />
                Use connection
              </>
            )}
          </button>
        </div>
        <hr />
        <p>
          Want AI included with Mininote?{' '}
          <button type="button" className="ai-link inline" onClick={join}>
            Join early access
          </button>
        </p>
      </form>
    </Dialog>
  )
}
