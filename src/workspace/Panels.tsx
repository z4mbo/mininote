import { Offline } from './Offline'
import { Covers } from './Covers'
import { useEffect, useState } from 'react'
import {
  Archive,
  ArrowRight,
  Check,
  Cloud,
  Folder,
  FolderOpen,
  History,
  Keyboard,
  LayoutTemplate,
  RotateCcw,
  Trash2,
} from 'lucide-react'
import { Action, Dialog, IconButton, mod } from '../ui'
import { storage } from '../core/db'
import { desktop } from '../core/disk'
import type { Note, Version } from '../core/model'
import { dirname, foldersOf, join, title } from '../core/paths'
import { Vaults } from './Vaults'
import { message } from '../core/store'
import type { Panel, Preferences, WorkspaceActions } from './types'

type Props = WorkspaceActions & {
  panel: Panel | null
  note?: Note
  prefs: Preferences
  update: (change: Partial<Preferences>) => void
  switchSource: () => void
}
const shortcutRows = [
  ['Search notes', mod + 'K'],
  ['Find a command', mod + 'P'],
  ['New note', mod + 'Shift+M'],
  ['Graph', mod + 'G'],
  ['Related notes', mod + 'Shift+G'],
  ['Outline and backlinks', mod + 'Alt+O'],
  ['Save now', mod + 'S'],
  ...(!desktop ? [['Share note', mod + 'Alt+S']] : []),
  ['Study', mod + 'Shift+L'],
  ['Calendar', mod + 'Alt+D'],
  ['Notes sidebar', mod + '['],
  ['Assistant sidebar', mod + ']'],
  ['Previous or next note', mod + 'Alt+[ ]'],
  ['Toggle Markdown', mod + 'Shift+E'],
  ['Focus mode', mod + 'Shift+F'],
  ['Bold', mod + 'B'],
  ['Italic', mod + 'I'],
  ['Undo', mod + 'Z'],
  ['Redo', mod + 'Shift+Z'],
  ['Insert block', '/'],
  ['Link a note', '[['],
  ['Link selected text', mod + 'Shift+K'],
  ['Save passage as note', mod + 'Alt+H'],
  ['Preview a link at the cursor', 'Alt+Enter'],
  ['Follow a link at the cursor', mod + 'Enter'],
  ['AI actions for selected text', 'Alt+↓'],
  ['Table options in a cell', 'Alt+↓'],
  ['Ask your vault', mod + 'Shift+J'],
  ['Insert equation', mod + '/'],
  ['Typeset a .tex document', mod + 'Enter'],
  ['Close menu', 'Esc'],
]
function versionDate(time: number) {
  return new Date(time).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
}

export function Panels(props: Props) {
  const { panel, note, book, show, notify, open, safe, prefs, update, switchSource } = props
  const { vault, notes } = book.state()
  const [name, setName] = useState('')
  const [confirm, setConfirm] = useState<string>()
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const [versions, setVersions] = useState<Version[]>([])
  const [selected, setSelected] = useState<Version>()
  useEffect(() => {
    if (panel === 'history' && note && !book.demo)
      void storage
        .history(note.id)
        .then((result) => {
          setVersions(result)
          setSelected(result[0])
        })
        .catch((e) => setError(message(e)))
  }, [panel, note?.id, book])
  function close() {
    show(null)
  }
  async function submit(action: () => unknown) {
    setError('')
    setPending(true)
    try {
      const result = await action()
      if (result !== false) close()
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError')) setError(message(e))
    } finally {
      setPending(false)
    }
  }
  const alert = error && (
    <div role="alert" className="small danger">
      {error}
    </div>
  )
  if (!panel || panel === 'sync') return null
  if (panel === 'demo')
    return (
      <Dialog title="Try Mininote" close={close}>
        <div className="form">
          <p>
            This sample notebook is yours to explore. Changes here disappear when you leave. Open
            your own notebook to keep writing.
          </p>
          <div className="form-end">
            <a className="button primary" href="/app">
              Open Mininote <ArrowRight />
            </a>
          </div>
        </div>
      </Dialog>
    )
  if (panel === 'newFolder' || panel === 'newVault') {
    const folder = panel === 'newFolder'
    return (
      <Dialog title={folder ? 'New folder' : 'New local vault'} close={close}>
        <form
          className="form"
          onSubmit={(e) => {
            e.preventDefault()
            void submit(() =>
              folder ? book.addFolder(name.trim()) : book.createVault(name.trim()),
            )
          }}
        >
          <label>
            {folder ? 'Folder name' : 'Vault name'}
            <input
              data-focus
              required
              maxLength={100}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={folder ? 'Projects or Projects/Archive' : 'Personal'}
            />
          </label>
          {!folder && (
            <p>
              This vault lives in {desktop ? 'this app’s local storage' : 'this browser'}. Choose
              “Open folder” instead to work directly with Markdown files.
            </p>
          )}
          {alert}
          <div className="form-end">
            <button type="button" className="button quiet" onClick={close}>
              Cancel
            </button>
            <button type="submit" className="button primary" disabled={pending || !name.trim()}>
              Create {folder ? 'folder' : 'vault'}
            </button>
          </div>
        </form>
      </Dialog>
    )
  }
  if (panel === 'vaults' || panel === 'backup')
    return <Vaults {...props} backup={panel === 'backup'} />
  if (panel === 'settings') {
    const themes: [Preferences['theme'], string][] = [
      ['light', 'Light'],
      ['dark', 'Dark'],
      ['system', 'System'],
    ]
    return (
      <Dialog title="Settings" close={close} className="preferences">
        <h3>Paper</h3>
        <div className="theme-picker">
          {themes.map(([key, label]) => (
            <button
              key={key}
              aria-pressed={key === prefs.theme}
              onClick={() => update({ theme: key })}
            >
              <span className={'theme-desk ' + key} aria-hidden="true">
                <i />
              </span>
              {label}
            </button>
          ))}
        </div>
        <h3>Writing</h3>
        <div className="preference">
          <span>Typeface</span>
          <div className="segments">
            {(['sans', 'serif', 'mono'] as const).map((f) => (
              <button
                key={f}
                className={'face-' + f}
                onClick={() => update({ font: f })}
                aria-pressed={prefs.font === f}
              >
                {f === 'sans' ? 'Sans' : f === 'serif' ? 'Serif' : 'Mono'}
              </button>
            ))}
          </div>
        </div>
        <label className="preference">
          <span>Text size</span>
          <input
            aria-label="Text size"
            type="range"
            min={14}
            max={22}
            value={prefs.size}
            onChange={(e) => update({ size: Number(e.target.value) })}
          />
          <small>{prefs.size}px</small>
        </label>
        <label className="preference">
          <span>Full width</span>
          <input
            type="checkbox"
            role="switch"
            checked={prefs.wide}
            onChange={(e) => update({ wide: e.target.checked })}
          />
        </label>
        <label className="preference">
          <span>Spell check</span>
          <input
            type="checkbox"
            role="switch"
            checked={prefs.spellcheck}
            onChange={(e) => update({ spellcheck: e.target.checked })}
          />
        </label>
        <label
          className="preference"
          title="Update matching links inside other notes in this vault. Originals are saved in version history."
        >
          <span>Update links on rename or move</span>
          <input
            type="checkbox"
            role="switch"
            checked={vault.updateLinks ?? vault.kind === 'browser'}
            onChange={(e) => book.setLinkUpdates(e.target.checked)}
          />
        </label>
        <h3>Notebook</h3>
        <Action icon={FolderOpen} onClick={() => show(book.demo ? 'demo' : 'vaults')}>
          Manage vaults
        </Action>
        <Action icon={Cloud} onClick={() => show(book.demo ? 'demo' : 'sync')}>
          Sync
        </Action>
        <Action icon={LayoutTemplate} onClick={() => show('templates')}>
          Templates
        </Action>
        <Action icon={Keyboard} onClick={() => show('shortcuts')}>
          Keyboard shortcuts
        </Action>
        {!book.demo && <Offline />}
        {!desktop && !book.demo && (
          <a className="about-link" href="/">
            About Mininote <ArrowRight size={13} />
          </a>
        )}
      </Dialog>
    )
  }
  if (panel === 'shortcuts')
    return (
      <Dialog title="Keyboard shortcuts" close={close}>
        {shortcutRows.map(([name, keys]) => (
          <div key={name} className="preference">
            <span>{name}</span>
            <kbd>{keys}</kbd>
          </div>
        ))}
      </Dialog>
    )
  if (panel === 'trash') {
    const trashed = notes.filter((n) => n.trashed).sort((a, b) => b.trashed! - a.trashed!)
    return (
      <Dialog title="Trash" close={close}>
        {trashed.length === 0 && (
          <div className="panel-empty">
            <Archive size={25} />
            No notes in the trash
          </div>
        )}
        {trashed.map((n) => (
          <div className="trash-row" key={n.id}>
            <div>
              <strong>{title(n.path)}</strong>
              <small>{versionDate(n.trashed!)}</small>
            </div>
            {confirm === n.id ? (
              <>
                <button className="button quiet" onClick={() => setConfirm(undefined)}>
                  Cancel
                </button>
                <button className="button danger-fill" onClick={() => safe(() => book.purge(n))}>
                  Delete forever
                </button>
              </>
            ) : (
              <>
                <IconButton
                  icon={RotateCcw}
                  label={'Restore ' + title(n.path)}
                  onClick={() =>
                    safe(() => {
                      book.restore(n)
                      open(n.id)
                    })
                  }
                />
                <IconButton
                  icon={Trash2}
                  label={'Delete ' + title(n.path) + ' forever'}
                  onClick={() => setConfirm(n.id)}
                />
              </>
            )}
          </div>
        ))}
        {vault.kind !== 'browser' && (
          <p className="explain">
            A backup stays in the hidden .mininote/trash folder, even after you delete a note
            forever.
          </p>
        )}
      </Dialog>
    )
  }
  if (!note) return null
  if (panel === 'move') {
    const folders = [
      '',
      ...foldersOf([
        ...notes.filter((n) => !n.trashed).map((n) => n.path),
        ...vault.folders.map((p) => join(p, '_')),
      ]),
    ]
    return (
      <Dialog title="Move note to" close={close}>
        {folders.map((path) => (
          <Action
            key={path}
            icon={dirname(note.path) === path ? Check : Folder}
            onClick={() => submit(() => book.rename(note, title(note.path), path))}
          >
            {path || vault.name}
          </Action>
        ))}
        {alert}
      </Dialog>
    )
  }
  if (panel === 'cover') return <Covers {...props} note={note} />
  if (panel === 'history')
    return (
      <Dialog title="Version history" className="history" close={close}>
        {alert}
        {versions.length ? (
          <>
            <select
              className="field"
              aria-label="Version"
              onChange={(e) => setSelected(versions[Number(e.target.value)])}
            >
              {versions.map((v, i) => (
                <option key={v.id} value={i}>
                  {versionDate(v.time)}
                </option>
              ))}
            </select>
            <pre>{selected?.text}</pre>
            <div className="form-end">
              <button
                className="button primary"
                onClick={() => {
                  if (selected) book.edit(note.id, selected.text, true)
                  close()
                  notify('Version restored')
                }}
              >
                Restore this version
              </button>
            </div>
          </>
        ) : (
          <div className="panel-empty">
            <History size={24} />
            Earlier versions will appear here
          </div>
        )}
        <p className="explain">Up to 20 versions are kept on this device as you edit.</p>
      </Dialog>
    )
  if (panel === 'sourceWarning')
    return (
      <Dialog title="Switch to blocks?" close={close}>
        <div className="form">
          <p>
            This file contains Markdown that blocks may change or omit. A local version will be
            saved before you switch. Stay in source view for an exact edit.
          </p>
          <div className="form-end">
            <button className="button quiet" onClick={close}>
              Keep source
            </button>
            <button
              className="button primary"
              onClick={() =>
                submit(async () => {
                  if (!book.demo) await storage.checkpoint(note, true)
                  switchSource()
                })
              }
            >
              Switch to blocks
            </button>
          </div>
          {alert}
        </div>
      </Dialog>
    )
  return null
}
