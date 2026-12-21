import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  Cloud,
  HardDrive,
  LoaderCircle,
  FolderOpen,
  ArrowLeft,
  RefreshCw,
  Server,
  Unplug,
} from 'lucide-react'
import { Waitlist } from '../Waitlist'
import { external, Dialog } from '../ui'
import { message } from '../core/store'
import type { Vault } from '../core/model'
import { canPick, desktop } from '../core/disk'
import { storage } from '../core/db'
import type { WorkspaceActions } from '../workspace/types'
import { connection, managed, transport, type Connection } from './client'
import type { useSync } from './controller'
import './sync.css'

type Mode = 'cloud' | 'self'
type Props = WorkspaceActions & {
  sync: ReturnType<typeof useSync>
  start?: Mode
  separate?: boolean
}

const amount = (n: number) => n.toLocaleString() + (n === 1 ? ' note' : ' notes')

export function SyncRoute({ cloud, active }: { cloud: boolean; active: boolean }) {
  return (
    <div className={'sync-route' + (active ? ' live' : '')} aria-hidden="true">
      <div className="sync-book">
        <img alt="" src="/art/kiyomizu-small.webp" />
      </div>
      <svg viewBox="0 0 170 76" fill="none" stroke="currentColor">
        <path
          className="sync-track"
          d="M1 54C50 65 34 8 71 16C113 25 69 70 66 44C62 18 115 24 164 38"
          strokeDasharray="2.1 3.6"
          strokeLinecap="round"
          strokeWidth="1.25"
        />
        <g className="sync-flyer">
          <path stroke="none" fill="currentColor" d="M-17-10L17 0L-12 11L-8 2Z" />
          <path fill="#8b2a1a" stroke="none" d="M-8 2L17 0L-6 5L-9 10Z" />
          <path d="M-8 2L17 0L-6 5" stroke="var(--paper)" strokeWidth=".95" />
        </g>
      </svg>
      <div className="sync-book" key={String(cloud)}>
        <img alt="" src={cloud ? '/art/satta-small.webp' : '/art/summit-small.webp'} />
      </div>
    </div>
  )
}
type Target = 'cache' | 'folder' | 'merge'
type Found = { config: Connection; count: number; vault: string }
export function SyncDialog({ book, show, notify, sync, start, separate = false }: Props) {
  const { vault, notes, isDetached } = book.state()
  const current = separate ? undefined : vault.connection
  const [mode, setMode] = useState<Mode>(current?.mode ?? start ?? 'self')
  const [address, setAddress] = useState(() =>
    location.hostname.endsWith('.ts.net') ? location.origin : '',
  )
  const [token, setToken] = useState('')
  const [pending, setPending] = useState(false)
  const [disconnect, setDisconnect] = useState(false)
  const [waitlist, setWaitlist] = useState(false)
  const [error, setError] = useState('')
  const [label, setLabel] = useState('')
  const [invite, setInvite] = useState(false)
  const [found, setFound] = useState<Found>()
  const [target, setTarget] = useState<Target>(desktop ? 'folder' : 'cache')
  const options: Target[] = desktop
    ? ['folder', 'cache']
    : canPick
      ? ['cache', 'folder']
      : ['cache']
  if (!separate) options.push('merge')
  const [folder, setFolder] = useState<Vault>()
  const controller = useRef(new AbortController())
  useEffect(() => () => controller.current.abort(), [])
  const cloud = mode === 'cloud'
  const { state } = sync
  const close = () => {
    if (!pending || !found) show(null)
  }
  const toggle = (s: Mode) => {
    if (s === mode || pending) return
    setMode(s)
    setToken('')
    setError('')
  }
  async function check() {
    if (pending) return
    setError('')
    setPending(true)
    try {
      const config = connection(cloud ? managed : address, token)
      const probe = await transport(config, controller.current.signal).read()
      if (controller.current.signal.aborted || vault.id !== book.state().vault.id) return
      setFound({ config, count: probe.data.files.length, vault: vault.id })
    } catch (e) {
      if (!controller.current.signal.aborted) setError(message(e))
    } finally {
      setPending(false)
    }
  }
  async function pick() {
    if (pending) return
    setPending(true)
    setError('')
    try {
      const picked = await book.chooseDownloadFolder()
      if (picked) setFolder(picked)
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError')) {
        setFolder(undefined)
        setError(message(e))
      }
    } finally {
      setPending(false)
    }
  }
  const merging = target === 'merge'
  async function connect() {
    if (!found || pending) return
    if (target === 'folder' && !folder) return
    setError('')
    setPending(true)
    try {
      const config = found.config
      const nextName =
        label.trim() || (cloud ? 'Mininote Cloud' : new URL(config.origin).hostname.split('.')[0])
      if (found.vault !== book.state().vault.id)
        throw Error('The active vault changed. Check the connection again.')
      if (merging) {
        if (separate || isDetached || book.state().vault.connection)
          throw Error('Reconnect the local vault first.')
        await book.flush()
        if (book.state().error) throw Error('Resolve the local save error first.')
      } else if (target === 'folder' && folder) await book.startDownloadFolder(folder)
      else await book.createVault(nextName)
      const active = book.state()
      if (
        merging
          ? active.vault.id !== found.vault
          : active.vault.id === found.vault || active.notes.length > 0
      )
        throw Error('This vault changed. Sync is still off.')
      const id = crypto.randomUUID()
      await storage.set('key:' + id, config.key)
      try {
        if (
          book.state().vault.id !== active.vault.id ||
          book.state().vault.connection ||
          (!merging && book.state().notes.length)
        )
          throw Error('This vault changed. Sync is still off.')
        await book.configureSync({ id, origin: config.origin, mode })
      } catch (e) {
        if (book.state().vault.connection?.id !== id) await storage.remove('key:' + id)
        throw e
      }
      setToken('')
      show(null)
      notify(found.count ? 'Connected · Downloading notes' : 'Connected to an empty vault')
    } catch (e) {
      if (!controller.current.signal.aborted) setError(message(e))
    } finally {
      setPending(false)
    }
  }
  if (waitlist) return <Waitlist close={() => setWaitlist(false)} />
  const feedback = error && (
    <p role="alert" className="danger">
      {error}
    </p>
  )
  const count = notes.filter((n) => !n.trashed).length
  if (found) {
    const select = (type: Target) => {
      setTarget(type)
      setError('')
    }
    return (
      <Dialog key="destination" title="Open vault" close={close} className="sync-dialog sync-found">
        <SyncRoute cloud={cloud} active={pending} />
        <h3>{found.count ? amount(found.count) : 'Empty vault'}</h3>
        <p className="sync-address">
          {cloud ? 'Mininote Cloud' : new URL(found.config.origin).host}
        </p>
        <form
          className="form"
          onSubmit={(e) => {
            e.preventDefault()
            void connect()
          }}
        >
          <div className="sync-destination" role="radiogroup" aria-label="Where to save this vault">
            {options.map((type) => {
              const chosen = target === type
              return (
                <div key={type} className={'sync-option' + (chosen ? ' chosen' : '')}>
                  <label>
                    <input
                      type="radio"
                      name="destination"
                      checked={chosen}
                      data-focus={chosen || undefined}
                      onChange={() => select(type)}
                      disabled={pending || (type === 'merge' && !!isDetached)}
                    />
                    <span>
                      {type === 'cache'
                        ? desktop
                          ? 'Keep in Mininote'
                          : 'Keep in this browser'
                        : type === 'folder'
                          ? 'Keep files in a folder'
                          : 'Sync ' + vault.name}
                    </span>
                    {type === 'merge' && <small>{amount(count)}</small>}
                  </label>
                  {chosen &&
                    (type === 'cache' ? (
                      <input
                        type="text"
                        aria-label="New vault name"
                        value={label}
                        onChange={(e) => setLabel(e.target.value)}
                        disabled={pending}
                        placeholder="New vault name (optional)"
                        maxLength={90}
                      />
                    ) : type === 'folder' ? (
                      <button
                        className="sync-folder"
                        type="button"
                        disabled={pending}
                        onClick={() => void pick()}
                      >
                        <FolderOpen size={16} />
                        <span>
                          {folder?.nativePath ?? folder?.name ?? 'Choose an empty folder'}
                        </span>
                        <span>{folder ? 'Change' : ''}</span>
                      </button>
                    ) : (
                      <p>
                        {isDetached
                          ? 'Reconnect this folder before you sync.'
                          : 'Local notes, images and covers will be shared with the server. Changes will sync both ways.'}
                      </p>
                    ))}
                </div>
              )
            })}
          </div>
          <p>
            {merging
              ? 'Make a backup before combining vaults.'
              : target === 'folder'
                ? 'Sync Markdown, TeX and inserted images in both directions.'
                : 'A separate vault keeps your current notes private.'}{' '}
            This device will remember your key.
          </p>
          {feedback}
          <div className="form-end">
            <button
              type="button"
              className="sync-help"
              disabled={pending}
              onClick={() => {
                setFound(undefined)
                setError('')
                setTarget(desktop ? 'folder' : 'cache')
                setFolder(undefined)
              }}
            >
              <ArrowLeft size={14} /> Back
            </button>
            <button
              className="button primary"
              disabled={pending || (merging && !!isDetached) || (target === 'folder' && !folder)}
            >
              {pending ? (
                <LoaderCircle className="spinning" />
              ) : merging ? (
                'Connect and sync'
              ) : (
                'Open vault'
              )}
              {!pending && <ArrowRight />}
            </button>
          </div>
        </form>
      </Dialog>
    )
  }
  return (
    <Dialog title="Vault sync" close={close} className="sync-dialog">
      {!current && (
        <div className="sync-modes">
          <button
            disabled={pending}
            aria-pressed={!cloud}
            data-focus={!cloud || undefined}
            onClick={() => toggle('self')}
          >
            <Server size={15} />
            Your server
          </button>
          <button
            disabled={pending}
            aria-pressed={cloud}
            data-focus={cloud || undefined}
            onClick={() => toggle('cloud')}
          >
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
          <div className="sync-local">
            <strong>{amount(notes.filter((n) => !n.trashed).length)}</strong>
            <span>
              {vault.nativePath ??
                vault.handle?.name ??
                (desktop ? 'On this device' : 'In this browser')}
            </span>
          </div>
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
          <p>Changes sync while this vault is open and when you come back online.</p>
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
            Keep a local copy on each device. We’ll host the sync server. Request early access to
            the private preview.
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
            void check()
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

          <p>
            <HardDrive size={13} /> Check vault reads the file list. The server operator can read
            any files you choose to sync.
          </p>
          {feedback}
          <div className="form-end">
            {!cloud ? (
              <button
                type="button"
                className="sync-help"
                onClick={() => external('https://github.com/z4mbo/mininote/tree/main/server')}
              >
                Server setup <ArrowUpRight size={13} />
              </button>
            ) : (
              <button
                type="button"
                className="sync-help"
                onClick={() => {
                  setInvite(false)
                  setError('')
                  setToken('')
                }}
                disabled={pending}
              >
                <ArrowLeft size={13} />
                Back
              </button>
            )}
            <button
              className="button primary"
              disabled={pending || !token.trim() || (!cloud && !address.trim())}
            >
              {pending ? (
                <LoaderCircle className="spinning" />
              ) : (
                <>
                  Check vault <ArrowRight />
                </>
              )}
            </button>
          </div>
        </form>
      )}
    </Dialog>
  )
}
