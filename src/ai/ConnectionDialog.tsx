import { useEffect, useRef, useState } from 'react'
import {
  ArrowUpRight,
  Check,
  Eye,
  EyeOff,
  KeyRound,
  LoaderCircle,
  CircleCheck,
  CircleX,
  ChevronDown,
  Unplug,
} from 'lucide-react'
import { Dialog, IconButton, external } from '../ui'
import { desktop } from '../core/disk'
import {
  builtIn,
  chatApps,
  currentConnection,
  providers,
  setConnection,
  type Connection,
  type ProviderId,
} from './providers'
import './connection.css'

const modes = [
  { id: 'chat', name: 'My chat' },
  { id: 'api', name: 'API keys' },
  { id: 'device', name: 'On device' },
] as const
const apiProviders = (Object.keys(providers) as ProviderId[]).filter((key) => !providers[key].noKey)
function group(id: ProviderId) {
  return id === 'chat' || id === 'codex' ? 'chat' : providers[id].noKey ? 'device' : 'api'
}

// Keep the same curve segments so the ink can move between connection types.
function Thread({ kind }: { kind: 'chat' | 'api' | 'device' }) {
  const shape = {
    chat: 'M-58 46 C70 46 109 61 158 39 C202 18 204 15 221 24 C252 40 220 70 186 52 C147 31 182 7 211 37 C246 71 279 39 458 44',
    api: 'M-58 46 C88 46 151 56 184 38 C213 22 230 19 232 38 C234 67 193 57 183 45 C145 4 216 12 211 41 C205 74 280 37 458 46',
    device:
      'M-58 46 C115 46 180 65 212 43 C231 27 205 14 190 22 C152 43 199 73 222 47 C239 29 209 1 186 25 C130 83 325 40 458 46',
  }[kind]
  return (
    <svg className="thread-art" viewBox="0 0 400 80" fill="none" aria-hidden="true">
      <g stroke="currentColor" strokeLinecap="round" strokeWidth="1.25">
        {[0, 1, 2, 3, 4].map((n) => (
          <path
            key={n}
            d={shape}
            transform={
              'translate(200 40) rotate(' +
              (n - 2) * 0.94 +
              ') scale(' +
              (1 + (n - 2) * 0.08) +
              ' ' +
              (1 + (n - 2) * 0.142) +
              ') translate(-200 -40)'
            }
            pathLength={1}
            opacity={1 - Math.abs(2 - n) * 0.13}
            style={{ animationDelay: n * 34 + 'ms' }}
          />
        ))}
      </g>
    </svg>
  )
}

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
  const [id, select] = useState<ProviderId>(before?.provider ?? (desktop ? 'codex' : 'chat'))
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
  const [available, setAvailable] = useState<boolean>()
  const mode = group(id)
  const api = mode === 'api'
  const manual = id === 'chat'
  const blocked = id === 'device' && !available
  function move(next: ProviderId) {
    if (next === id || checking) return
    setError('')
    select(next)
    setKey(next === before?.provider ? before.key : '')
    setModel(next === before?.provider ? before.model : providers[next].model)
    reveal(false)
  }
  function changeMode(index: number) {
    const next = modes[index].id
    move(
      next === mode
        ? id
        : before && group(before.provider) === next
          ? before.provider
          : next === 'chat'
            ? desktop
              ? 'codex'
              : 'chat'
            : next === 'device'
              ? 'ollama'
              : 'openai',
    )
  }
  useEffect(() => {
    if (id !== 'device') return
    let ignore = false
    setAvailable(undefined)
    async function check() {
      try {
        const ready = await builtIn?.availability()
        if (!ignore) setAvailable(ready === 'available')
      } catch {
        if (!ignore) setAvailable(false)
      }
    }
    void check()
    return () => {
      ignore = true
    }
  }, [id])
  async function connect() {
    if (checking || blocked || !model.trim() || (api && !key.trim())) return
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
      <Thread kind={mode} />
      <div className="connection-tabs" role="tablist" aria-label="Connection type">
        {modes.map((item, index) => (
          <button
            key={item.id}
            type="button"
            id={'ai-tab-' + item.id}
            role="tab"
            aria-controls="connection-options"
            aria-selected={mode === item.id}
            data-focus={mode === item.id ? '' : undefined}
            tabIndex={mode === item.id ? 0 : -1}
            disabled={checking}
            onClick={() => changeMode(index)}
            onKeyDown={(e) => {
              const next =
                e.key === 'Home'
                  ? 0
                  : e.key === 'End'
                    ? 2
                    : e.key === 'ArrowLeft'
                      ? (index + 2) % 3
                      : e.key === 'ArrowRight'
                        ? (index + 1) % 3
                        : -1
              if (next < 0) return
              e.preventDefault()
              changeMode(next)
              document.getElementById('ai-tab-' + modes[next].id)?.focus()
            }}
          >
            {item.name}
          </button>
        ))}
        <i
          style={{
            transform: 'translateX(' + modes.findIndex((item) => mode === item.id) * 100 + '%)',
          }}
        />
      </div>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault()
          void connect()
        }}
      >
        <div
          id="connection-options"
          role="tabpanel"
          aria-labelledby={'ai-tab-' + mode}
          className="connection-panel"
        >
          <div className="connection-body" key={mode}>
            {mode === 'chat' ? (
              <>
                {desktop && (
                  <label>
                    Use
                    <span className="connection-picker">
                      <select
                        disabled={checking}
                        value={id}
                        onChange={(e) => move(e.target.value as ProviderId)}
                      >
                        <option value="codex">ChatGPT via Codex</option>
                        <option value="chat">Copy and paste</option>
                      </select>
                      <ChevronDown size={15} />
                    </span>
                  </label>
                )}
                {manual ? (
                  <>
                    <label>
                      Chat app
                      <span className="connection-picker">
                        <select
                          aria-label="Chat app"
                          value={model}
                          onChange={(e) => setModel(e.target.value)}
                        >
                          <option value={provider.model}>Choose each time</option>
                          {chatApps.map(([name]) => (
                            <option key={name}>{name}</option>
                          ))}
                        </select>
                        <ChevronDown size={15} />
                      </span>
                    </label>
                    <div className="connection-steps">
                      <p>
                        <span>1</span>Copy your prompt into{' '}
                        {model === provider.model ? 'your usual chat' : model}.
                      </p>
                      <p>
                        <span>2</span>Paste the reply here to review and save it.
                      </p>
                    </div>
                    {!desktop && (
                      <p className="connection-caption">
                        Prefer to use ChatGPT directly?{' '}
                        <button
                          className="ai-link"
                          type="button"
                          onClick={() => void external('https://mininote.imbored.fun/?download')}
                        >
                          Get the desktop app <ArrowUpRight size={13} />
                        </button>
                      </p>
                    )}
                  </>
                ) : (
                  <>
                    <p>
                      Use your ChatGPT plan through Codex. Sign in once with{' '}
                      <code>codex login</code> on this computer.
                    </p>
                    <p className="connection-caption">
                      Connecting checks your sign-in without sending a note. Writing requests count
                      toward your plan.
                    </p>
                  </>
                )}
              </>
            ) : (
              <>
                <label>
                  {api ? 'Provider' : 'Local model'}
                  <span className="connection-picker">
                    <select
                      aria-label={api ? 'Provider' : 'Local model'}
                      value={id}
                      onChange={(e) => move(e.target.value as ProviderId)}
                    >
                      {(api ? apiProviders : (['ollama', 'device'] as ProviderId[])).map(
                        (provider) => (
                          <option key={provider} value={provider}>
                            {providers[provider].name}
                          </option>
                        ),
                      )}
                    </select>
                    <ChevronDown size={15} />
                  </span>
                </label>
                {api && (
                  <div className="connection-key">
                    <label htmlFor="ai-api-key">API key</label>
                    <button
                      type="button"
                      className="ai-link"
                      onClick={() => void external(provider.console!)}
                    >
                      Get a key <ArrowUpRight size={13} />
                    </button>
                    <span className="key-entry">
                      <KeyRound size={15} />
                      <input
                        id="ai-api-key"
                        aria-label="API key"
                        required
                        value={key}
                        type={visible ? 'text' : 'password'}
                        placeholder="Paste a personal key"
                        autoComplete="off"
                        autoCorrect="off"
                        autoCapitalize="off"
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
                  </div>
                )}
                {(api || id === 'ollama') && (
                  <label>
                    Model
                    <input
                      aria-label="Model"
                      required
                      value={model}
                      placeholder={provider.model}
                      autoCapitalize="off"
                      autoComplete="off"
                      spellCheck={false}
                      maxLength={160}
                      onChange={(e) => setModel(e.target.value)}
                    />
                  </label>
                )}
                {api ? (
                  <p className="connection-caption">
                    Requests go directly to {provider.name.split(' · ')[0]} and may use paid
                    credits. Your key stays in memory until you disconnect or reload.
                  </p>
                ) : id === 'ollama' ? (
                  <p className="connection-caption">
                    Use a model installed in Ollama at <code>127.0.0.1:11434</code>.{' '}
                    {desktop
                      ? 'Only the model you choose receives your prompt.'
                      : 'If your browser blocks the connection, try Mininote desktop.'}
                  </p>
                ) : (
                  <div className="connection-status" role="status">
                    {available == null ? (
                      <LoaderCircle className="spinning" />
                    ) : available ? (
                      <CircleCheck />
                    ) : (
                      <CircleX />
                    )}
                    <p>
                      {available == null
                        ? 'Checking this browser…'
                        : available
                          ? 'Your browser has a model ready. Your prompt stays on this device.'
                          : 'No built-in model is ready in this browser. You can use Ollama or choose My chat.'}
                    </p>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
        {error && (
          <p role="alert" className="danger">
            {error}
          </p>
        )}
        <div className="form-end">
          {before && (
            <button
              type="button"
              className="button quiet"
              disabled={checking}
              onClick={() => save()}
            >
              <Unplug />
              Disconnect
            </button>
          )}
          <button
            className="button primary"
            disabled={checking || blocked || (api && !key.trim()) || !model.trim()}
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
        <div className="connection-join">
          <span>Mininote Cloud</span>
          <button type="button" className="ai-link" onClick={join} disabled={checking}>
            Join early access <ArrowUpRight size={13} />
          </button>
        </div>
      </form>
    </Dialog>
  )
}
