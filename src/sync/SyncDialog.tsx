import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  Cloud,
  HardDrive,
  LoaderCircle,
  Monitor,
  RefreshCw,
  Server,
  Unplug,
} from 'lucide-react'
import { Waitlist } from '../Waitlist'
import { external, Dialog } from '../ui'
import { message } from '../core/store'
import { storage } from '../core/db'
import type { WorkspaceActions } from '../workspace/types'
import { connection, managed, transport } from './client'
import type { useSync } from './controller'
import './sync.css'

type Mode = 'cloud' | 'self'
type Props = WorkspaceActions & {
  sync: ReturnType<typeof useSync>
  start?: Mode
  separate?: boolean
}
export function SyncRoute({ cloud, active }: { cloud: boolean; active: boolean }) {
  const Target = cloud ? Cloud : Server
  return (
    <div className={'sync-route' + (active ? ' live' : '')} aria-hidden="true">
      <i>
        <Monitor />
      </i>
      <svg viewBox="0 0 170 44" fill="none" stroke="currentColor">
        <path d="M0 22C43 23 43 2 85 5C119 7 125 23 170 22M0 22C43 23 43 40 85 39C128 38 132 22 170 22" />
        <path d="M0 22H170" />
        <circle r="3" cx="85" cy="5" />
        <circle r="3" cx="85" cy="39" />
      </svg>
      <i>
        <Target />
      </i>
    </div>
  )
}
export function SyncDialog({ book, show, notify, sync, start, separate = false }: Props) {
  const { vault, notes, isDetached } = book.state()
  const current = separate ? undefined : vault.connection
  const [mode, setMode] = useState<Mode>(current?.mode ?? start ?? 'self')
  const [address, setAddress] = useState(() =>
    location.hostname.endsWith('.ts.net') ? location.origin : '',
  )
  const [token, setToken] = useState('')
  const [merge, setMerge] = useState(false)
  const [pending, setPending] = useState(false)
  const [disconnect, setDisconnect] = useState(false)
  const [waitlist, setWaitlist] = useState(false)
  const [error, setError] = useState('')
  const [label, setLabel] = useState('')
  const [invite, setInvite] = useState(false)
  const controller = useRef(new AbortController())
  useEffect(() => () => controller.current.abort(), [])
  const cloud = mode === 'cloud'
  const { state } = sync
  const close = () => show(null)
  const toggle = (s: Mode) => {
    if (s === mode) return
    setMode(s)
    setToken('')
    setError('')
  }
  async function connect() {
    setError('')
    setPending(true)
    try {
      const config = connection(cloud ? managed : address, token)
      const probe = await transport(config, controller.current.signal).read()
      if (controller.current.signal.aborted || vault.id !== book.state().vault.id) return
      if (!merge)
        await book.createVault(
          label.trim() ||
            (cloud ? 'Mininote Cloud' : new URL(config.origin).hostname.split('.')[0]),
        )
      const id = crypto.randomUUID()
      await storage.set('key:' + id, config.key)
      await book.configureSync({ id, origin: config.origin, mode })
      setToken('')
      close()
      notify(
        probe.data.files.length ? 'Connected · Downloading notes' : 'Connected to an empty vault',
      )
    } catch (e) {
      if (!controller.current.signal.aborted) setError(message(e))
    } finally {
      setPending(false)
    }
  }
  if (waitlist) return <Waitlist close={() => setWaitlist(false)} />
  return (
    <Dialog title="Vault sync" close={close} className="sync-dialog">
      {!current && (
        <div className="segments sync-modes">
          <button disabled={pending} aria-pressed={!cloud} onClick={() => toggle('self')}>
            <Server size={15} />
            Your server
          </button>
          <button disabled={pending} aria-pressed={cloud} onClick={() => toggle('cloud')}>
            <Cloud size={16} />
            Mininote Cloud
          </button>
        </div>
      )}
      <SyncRoute cloud={cloud} active={state.phase === 'working' || pending} />
      {current ? (
        <div className="form sync-status">
          <h3>{vault.name}</h3>
          <p>{cloud ? 'Mininote Cloud' : current.origin}</p>
          <div className="sync-line" role="status">
            {state.phase === 'complete' ? (
              <Check />
            ) : (
              <RefreshCw className={state.phase === 'working' ? 'spinning' : ''} />
            )}
            <span>{sync.label}</span>
            {state.when && (
              <time>
                Last sync{' '}
                {new Date(state.when).toLocaleTimeString(undefined, {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </time>
            )}
          </div>
          {state.error && (
            <p role="alert" className="danger">
              {state.error}
            </p>
          )}
          <p>
            Changes sync when you open this vault, while you write and when you come back online.
          </p>
          {disconnect && (
            <p>
              Disconnect this device? Your notes stay here and on the server. This device will
              forget the key.
            </p>
          )}
          <div className="form-end">
            {disconnect ? (
              <>
                <button className="button quiet" onClick={() => setDisconnect(false)}>
                  Cancel
                </button>
                <button
                  className="button danger-fill"
                  onClick={() =>
                    void sync
                      .disconnect()
                      .then(close)
                      .catch((e) => setError(message(e)))
                  }
                >
                  Disconnect device
                </button>
              </>
            ) : (
              <>
                <button className="button quiet" onClick={() => setDisconnect(true)}>
                  <Unplug />
                  Disconnect
                </button>
                <button
                  className="button primary"
                  disabled={state.phase === 'working'}
                  onClick={() => void sync.run()}
                >
                  <RefreshCw />
                  Sync now
                </button>
              </>
            )}
          </div>
          {error && (
            <p className="danger" role="alert">
              {error}
            </p>
          )}
        </div>
      ) : cloud && !invite ? (
        <div className="form invite-info">
          <h3>Your vault, on every device.</h3>
          <p>
            Use the same editor, AI tools and graph. We’ll take care of running the sync server.
            Request an invitation to the private preview.
          </p>
          <button type="button" className="button primary" onClick={() => setWaitlist(true)}>
            Join early access <ArrowRight />
          </button>
          <button className="button quiet" onClick={() => setInvite(true)}>
            I have a sync key
          </button>
        </div>
      ) : (
        <form
          className="form connect-sync"
          onSubmit={(e) => {
            e.preventDefault()
            void connect()
          }}
        >
          {!cloud && (
            <label>
              Server address
              <input
                type="url"
                required
                autoComplete="url"
                placeholder="https://your-server.ts.net:8443"
                value={address}
                disabled={pending}
                onChange={(e) => setAddress(e.target.value)}
              />
            </label>
          )}
          <label>
            {cloud ? 'Private invitation key' : 'Sync key'}
            <input
              type="password"
              autoComplete="off"
              spellCheck={false}
              required
              maxLength={160}
              placeholder="mn_…"
              value={token}
              disabled={pending}
              onChange={(e) => setToken(e.target.value)}
            />
          </label>
          <div className="sync-destination">
            <label>
              <input
                type="radio"
                name="destination"
                checked={!merge}
                onChange={() => setMerge(false)}
                disabled={pending}
              />
              <span>Open as a separate vault</span>
            </label>
            {!merge && (
              <input
                type="text"
                aria-label="New vault name"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                disabled={pending}
                placeholder="Vault name (optional)"
                maxLength={90}
              />
            )}
            {!separate && (
              <label>
                <input
                  type="radio"
                  name="destination"
                  checked={merge}
                  onChange={() => setMerge(true)}
                  disabled={pending || !!isDetached}
                />
                <span>
                  Sync <strong>{vault.name}</strong> · {notes.filter((n) => !n.trashed).length}{' '}
                  notes
                </span>
              </label>
            )}
          </div>
          <p>
            <HardDrive size={13} /> This device remembers the key for automatic sync.{' '}
            {merge
              ? 'This shares this vault’s existing notes and covers with the server.'
              : 'Your other vaults stay separate.'}{' '}
            The server operator can read synced files.
          </p>
          {error && (
            <p role="alert" className="danger">
              {error}
            </p>
          )}
          <div className="form-end">
            {!cloud && (
              <button
                type="button"
                className="sync-help"
                onClick={() => external('https://github.com/z4mbo/mininote/tree/main/server')}
              >
                Server setup <ArrowUpRight size={13} />
              </button>
            )}
            <button
              className="button primary"
              disabled={pending || !token.trim() || (!cloud && !address.trim())}
            >
              {pending ? (
                <LoaderCircle className="spinning" />
              ) : merge ? (
                'Connect and sync'
              ) : (
                'Open vault'
              )}
              {!pending && <ArrowRight />}
            </button>
          </div>
        </form>
      )}
    </Dialog>
  )
}
