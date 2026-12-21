import { useMemo, useRef, useState, type ChangeEvent } from 'react'
import {
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronRight,
  Cloud,
  FileArchive,
  FileUp,
  FolderOpen,
  HardDrive,
  Images,
  Plus,
  RefreshCw,
  Server,
} from 'lucide-react'
import { SyncRoute } from '../sync/SyncDialog'
import { Dialog } from '../ui'
import { message } from '../core/store'
import { canPick, desktop } from '../core/disk'
import { exportVault, importMarkdown } from '../core/transfer'
import { Artwork } from './Covers'
import type { WorkspaceActions } from './types'
import './vaults.css'

const scopes = [
  ['local', 'Local', HardDrive],
  ['self', 'Server', Server],
  ['cloud', 'Cloud', Cloud],
] as const
const countLabel = (n: number) => n + (n === 1 ? ' note' : ' notes')

export function Vaults({
  book,
  show,
  notify,
  backup = false,
}: WorkspaceActions & { backup?: boolean }) {
  const { vault, vaults, notes, isDetached } = book.state()
  const [scope, setScope] = useState<(typeof scopes)[number][0]>(vault.connection?.mode ?? 'local')
  const [transfer, change] = useState(backup)
  const [error, setError] = useState('')
  const [pending, setPending] = useState('')
  const files = useRef<HTMLInputElement>(null)
  const archive = useRef<HTMLInputElement>(null)
  const [picked, select] = useState<Set<string>>(new Set())
  const existing = useMemo(
    () => (transfer && !isDetached ? book.externalImages() : []),
    [transfer, isDetached, book, notes, vault.id],
  )
  const current = notes.filter((n) => !n.trashed)
  const covers = [
    ...new Set(
      [...current]
        .sort(
          (a, b) =>
            Number(b.id === vault.selected) - Number(a.id === vault.selected) ||
            b.modified - a.modified,
        )
        .map((n) => n.cover)
        .filter((id): id is string => !!id),
    ),
  ]
    .slice(0, 3)
    .reverse()
  const visible = vaults.filter((v) => (v.connection?.mode ?? 'local') === scope)
  const relevant = visible.some((v) => v.id === vault.id)
  const cloud = scope === 'cloud'
  const local = scope === 'local'
  function close() {
    if (!pending) show(null)
  }
  async function submit(description: string, action: () => Promise<unknown>) {
    if (pending) return
    setError('')
    setPending(description)
    try {
      const result = await action()
      if (result !== false) show(null)
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError')) setError(message(e))
    } finally {
      setPending('')
    }
  }
  function importFiles(e: ChangeEvent<HTMLInputElement>, zip = false) {
    const chosen = Array.from(e.target.files ?? [])
    e.target.value = ''
    if (!chosen.length) return
    void submit(zip ? 'Verifying backup…' : 'Reading files…', async () => {
      if (zip) {
        const n = await book.restoreVault(chosen[0])
        notify('Restored ' + countLabel(n) + ' in a new local vault')
      } else {
        const added = await importMarkdown(chosen)
        book.addNotes(added)
        notify('Imported ' + countLabel(added.length))
      }
    })
  }
  return (
    <Dialog
      title={transfer ? 'Import & backup' : 'Your vaults'}
      close={close}
      className="vaults-dialog"
    >
      <fieldset disabled={!!pending} aria-busy={!!pending}>
        {transfer ? (
          <div className="vault-tools" key="tools">
            <button
              className="vault-return"
              onClick={() => {
                change(false)
                setError('')
              }}
              data-focus
            >
              <ArrowLeft size={14} />
              {vault.name}
            </button>
            <button onClick={() => submit('Preparing backup…', () => exportVault(book))}>
              <ArrowDownToLine />
              <span>
                Export vault as ZIP
                <small>Notes, templates, linked images, covers and study progress.</small>
              </span>
              <ChevronRight />
            </button>
            <button onClick={() => archive.current?.click()}>
              <FileArchive />
              <span>
                Restore ZIP
                <small>Open a separate local vault. Your current notes stay in place.</small>
              </span>
              <ChevronRight />
            </button>
            <input
              hidden
              ref={archive}
              type="file"
              aria-label="Select backup ZIP"
              accept=".zip,application/zip"
              onChange={(e) => importFiles(e, true)}
            />
            <button onClick={() => files.current?.click()}>
              <FileUp />
              <span>
                Import notes<small>Add Markdown and LaTeX files to {vault.name}.</small>
              </span>
              <ChevronRight />
            </button>
            <input
              hidden
              ref={files}
              type="file"
              multiple
              aria-label="Choose notes to import"
              accept=".md,.tex,text/markdown,application/x-tex"
              onChange={(e) => importFiles(e)}
            />
            {!!existing.length && (
              <details className="image-copies">
                <summary>
                  <Images size={17} />
                  Copy linked images for sync
                  <ChevronRight size={15} />
                </summary>
                <div>
                  Create still WebP copies in Attachments and update the links in your notes. The
                  originals stay in place. You can restore earlier versions from History.
                </div>
                {vault.connection && (
                  <div>
                    Copies will sync to{' '}
                    {vault.connection.mode === 'cloud' ? 'Mininote Cloud' : vault.connection.origin}
                    .
                  </div>
                )}
                <section aria-label="Linked images">
                  {existing.map((path) => (
                    <label key={path} title={path}>
                      <input
                        type="checkbox"
                        checked={picked.has(path)}
                        onChange={(e) => {
                          const updated = new Set(picked)
                          if (e.target.checked) updated.add(path)
                          else updated.delete(path)
                          select(updated)
                        }}
                      />
                      <span>{path}</span>
                    </label>
                  ))}
                </section>
                <button
                  className="button primary"
                  disabled={!picked.size}
                  onClick={() =>
                    submit('Preparing images…', async () => {
                      const changed = await book.makePortable([...picked], setPending)
                      notify('Updated image links in ' + countLabel(changed))
                    })
                  }
                >
                  Copy {picked.size || ''} {picked.size === 1 ? 'image' : 'images'} and update links
                </button>
              </details>
            )}
            <p>Backups are plain files. Keep them somewhere private.</p>
          </div>
        ) : (
          <>
            <div className="vault-tabs" data-scope={scope} role="group" aria-label="Vault location">
              {scopes.map(([value, label, Icon]) => (
                <button
                  key={value}
                  onClick={() => {
                    setScope(value)
                    setError('')
                  }}
                  aria-pressed={scope === value}
                >
                  <Icon size={15} />
                  {label}
                </button>
              ))}
            </div>
            <div className="vault-places" key={scope}>
              {!visible.length && !local && <SyncRoute cloud={cloud} active={false} />}
              <div className="vault-rows">
                {visible.map((v) => {
                  const active = v.id === vault.id
                  const Icon = local
                    ? v.kind === 'browser'
                      ? HardDrive
                      : FolderOpen
                    : cloud
                      ? Cloud
                      : Server
                  const detail =
                    v.connection?.origin ??
                    v.nativePath ??
                    (v.kind === 'folder'
                      ? 'Local folder'
                      : desktop
                        ? 'On this device'
                        : 'This browser')
                  return (
                    <button
                      key={v.id}
                      className="vault-item"
                      aria-current={active ? 'true' : undefined}
                      onClick={() =>
                        active ? close() : submit('Opening vault…', () => book.switchVault(v.id))
                      }
                    >
                      {active && covers.length ? (
                        <span className="file-fan" aria-hidden="true">
                          {covers.map((id) => (
                            <i key={id} data-cover={id}>
                              <Artwork id={id} thumb />
                            </i>
                          ))}
                        </span>
                      ) : (
                        <span className="vault-mark">
                          <Icon size={20} />
                        </span>
                      )}
                      <span className="vault-name">
                        <strong>{v.name}</strong>
                        <small title={detail}>
                          {active && countLabel(current.length) + ' · '}
                          {detail}
                        </small>
                      </span>
                      {active ? <Check size={17} /> : <ChevronRight size={16} />}
                    </button>
                  )
                })}
                {!visible.length && (
                  <p>
                    {local
                      ? 'Your local folders and private vaults will appear here.'
                      : cloud
                        ? 'Keep your notes in sync without running a server. Cloud access is by invitation.'
                        : 'Sync devices through your own server. Your notes stay available offline.'}
                  </p>
                )}
              </div>
              <div className="vault-actions">
                {local ? (
                  <>
                    {canPick && (
                      <button onClick={() => submit('Opening folder…', () => book.pick())}>
                        <FolderOpen />
                        Open folder
                      </button>
                    )}
                    <button onClick={() => show('newVault')}>
                      <Plus />
                      Create local vault
                    </button>
                  </>
                ) : (
                  <button onClick={() => show(cloud ? 'openCloud' : 'openServer')}>
                    <Plus />
                    {cloud ? 'Open Mininote Cloud' : 'Connect a server'}
                  </button>
                )}
                {relevant && vault.kind !== 'browser' && (
                  <button
                    onClick={() =>
                      submit('Checking files…', () =>
                        isDetached ? book.reconnect() : book.refresh(),
                      )
                    }
                  >
                    <RefreshCw />
                    {isDetached ? 'Reconnect folder' : 'Refresh from disk'}
                  </button>
                )}
              </div>
              {local && !canPick && <p>Open a folder in the desktop app, Chrome or Edge.</p>}
            </div>
            {relevant && (
              <div className="vault-foot">
                <button
                  onClick={() => {
                    change(true)
                    setError('')
                  }}
                >
                  Import &amp; backup <ArrowRight />
                </button>
                <button onClick={() => show('sync')}>
                  {vault.connection ? 'Manage sync' : 'Set up sync'}
                  <ArrowUpRight />
                </button>
              </div>
            )}
          </>
        )}
      </fieldset>
      {pending && <p role="status">{pending}</p>}
      {error && (
        <p role="alert" className="small danger">
          {error}
        </p>
      )}
    </Dialog>
  )
}
