import { useEffect, useState, type DragEvent } from 'react'
import {
  BookOpen,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  Cloud,
  FileText,
  Flower2,
  Folder,
  FolderOpen,
  FolderPlus,
  Lightbulb,
  Pin,
  PinOff,
  Plus,
  Search,
  Settings2,
  SquarePen,
  Trash2,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react'
import { desktop } from '../core/disk'
import { IconButton, mod, external } from '../ui'
import { basename, dirname, foldersOf, join, title } from '../core/paths'
import type { Note, Snapshot } from '../core/model'
import type { WorkspaceActions } from './types'

export function NoteIcon({ n, size = 16 }: { n: Note; size?: number }) {
  const name = title(n.path)
  const Icon: LucideIcon =
    n.cover === 'kyoto'
      ? Flower2
      : name === 'Ideas'
        ? Lightbulb
        : name === 'Reading list'
          ? BookOpen
          : FileText
  return (
    <Icon
      size={size}
      className={n.cover === 'kyoto' ? 'flower' : name === 'Ideas' ? 'lightbulb' : ''}
    />
  )
}

type Props = WorkspaceActions & {
  state: Snapshot
  collapse: () => void
  today: () => void
  syncLabel: string
  graph: boolean
  pinned: boolean
  pin: () => void
}
export function Sidebar({
  state,
  book,
  collapse,
  open,
  create,
  show,
  today,
  safe,
  syncLabel,
  graph,
  pinned,
  pin,
}: Props) {
  const [closed, setClosed] = useState<Set<string>>(
    new Set(['Journal', 'Study', 'Templates', 'Connections']),
  )
  const [drop, setDrop] = useState<string | null>(null)
  const [all, setAll] = useState(true)
  const [favorites, setFavorites] = useState(true)
  const notes = state.notes.filter((n) => !n.trashed)
  const active = notes.find((n) => n.id === state.active)
  const paths = foldersOf(
    notes.map((n) => n.path).concat(state.vault.folders.map((p) => join(p, '_'))),
  )
  useEffect(() => {
    if (!active?.path) return
    setClosed((previous) => {
      const next = new Set(previous)
      let path = dirname(active.path)
      while (path) {
        next.delete(path)
        path = dirname(path)
      }
      return next
    })
  }, [active?.path])
  function chooseFolder(path: string) {
    const next = new Set(closed)
    if (next.has(path)) next.delete(path)
    else next.add(path)
    setClosed(next)
  }
  function dropTarget(path: string) {
    return {
      onDragOver: (e: DragEvent) => {
        if (!e.dataTransfer.types.includes('application/x-mininote')) return
        e.preventDefault()
        e.stopPropagation()
        setDrop(path)
      },
      onDragLeave: () => setDrop(null),
      onDrop: (e: DragEvent) => {
        const id = e.dataTransfer.getData('application/x-mininote')
        if (!id) return
        e.preventDefault()
        e.stopPropagation()
        setDrop(null)
        const n = notes.find((n) => n.id === id)
        if (n) safe(() => book.rename(n, title(n.path), path))
      },
    }
  }
  function noteRow(n: Note, depth = 0) {
    return (
      <button
        className={'side-row note-row ' + (!graph && n.id === state.active ? 'selected' : '')}
        key={n.id}
        style={{ paddingLeft: 10 + depth * 18 }}
        aria-current={!graph && n.id === state.active ? 'page' : undefined}
        title={n.path}
        onClick={() => open(n.id)}
        draggable
        onDragStart={(e) => {
          e.dataTransfer.setData('application/x-mininote', n.id)
          e.dataTransfer.effectAllowed = 'move'
        }}
      >
        <NoteIcon n={n} />
        <span>{title(n.path)}</span>
      </button>
    )
  }
  function tree(parent: string, depth = 0): React.ReactNode {
    return (
      <>
        {paths
          .filter((p) => dirname(p) === parent)
          .map((path) => {
            const isClosed = closed.has(path)
            const FolderIcon = isClosed ? Folder : FolderOpen
            return (
              <div key={path}>
                <div
                  className={'folder-line ' + (drop === path ? 'over' : '')}
                  {...dropTarget(path)}
                >
                  <button
                    type="button"
                    className="side-row folder-row"
                    style={{ paddingLeft: 8 + depth * 18 }}
                    aria-expanded={!isClosed}
                    onClick={() => chooseFolder(path)}
                  >
                    <ChevronRight className={isClosed ? '' : 'turn'} size={13} />
                    <FolderIcon size={16} />
                    <span>{basename(path)}</span>
                  </button>
                  <IconButton
                    icon={Plus}
                    size={15}
                    label={'Add note to ' + path}
                    onClick={() => create(path)}
                  />
                </div>
                {!isClosed && tree(path, depth + 1)}
              </div>
            )
          })}
        {notes
          .filter((n) => dirname(n.path) === parent)
          .sort((a, b) => a.path.localeCompare(b.path))
          .map((n) => noteRow(n, depth))}
      </>
    )
  }

  return (
    <aside className="sidebar" aria-label="Notebook sidebar">
      <div className="side-head">
        <button
          className="vault-switch"
          aria-label={'Vault menu, ' + state.vault.name}
          onClick={() => show(book.demo ? 'demo' : 'vaults')}
        >
          <span>{state.vault.name}</span>
          <ChevronDown size={14} />
        </button>
        <IconButton
          className="pin-library"
          icon={pinned ? PinOff : Pin}
          label={pinned ? 'Unpin notes' : 'Pin notes'}
          onClick={pin}
          size={15}
        />
        <IconButton icon={X} label="Close notes" onClick={collapse} size={16} />
      </div>
      <div className="side-actions">
        <button className="side-row" onClick={() => show('search')}>
          <Search size={16} />
          <span>Search</span>
          <kbd>{mod}K</kbd>
        </button>
        <button className="side-row" onClick={() => create()}>
          <SquarePen size={16} />
          <span>New note</span>
        </button>
        <button className="side-row" onClick={today}>
          <CalendarDays size={16} />
          <span>Today</span>
        </button>
        {!book.demo && (
          <button
            className="side-row"
            onClick={() => {
              if (desktop) void external('https://mininote.imbored.fun/app/shared')
              else
                void book.flush().then(() => {
                  if (!book.state().error) location.assign('/app/shared')
                })
            }}
          >
            <Users size={16} />
            <span>Shared workspaces</span>
          </button>
        )}
      </div>
      <nav className="side-nav" aria-label="Notes">
        {notes.some((n) => n.favorite) && (
          <section>
            <div className="side-label">
              <button onClick={() => setFavorites(!favorites)} aria-expanded={favorites}>
                Favorites
                <ChevronRight size={12} className={favorites ? 'turn' : ''} />
              </button>
            </div>
            {favorites &&
              notes
                .filter((n) => n.favorite)
                .sort(
                  (a, b) => Number(!!b.cover) - Number(!!a.cover) || a.path.localeCompare(b.path),
                )
                .map((n) => noteRow(n))}
          </section>
        )}
        <section>
          <div className={'side-label ' + (drop === '' ? 'over' : '')} {...dropTarget('')}>
            <button onClick={() => setAll(!all)} aria-expanded={all}>
              All notes
              <ChevronRight size={12} className={all ? 'turn' : ''} />
            </button>
            <IconButton
              icon={FolderPlus}
              label="New folder"
              size={14}
              onClick={() => show('newFolder')}
            />
            <IconButton icon={Plus} label="New note at root" size={15} onClick={() => create('')} />
          </div>
          {all && tree('')}
          {!notes.length && (
            <button className="empty-sidebar" onClick={() => create('')}>
              Create your first note
            </button>
          )}
        </section>
      </nav>
      <div className="side-footer">
        <button className="side-row" onClick={() => show('trash')}>
          <Trash2 size={16} />
          <span>Trash</span>
        </button>
        <button className="side-row" onClick={() => show('settings')}>
          <Settings2 size={16} />
          <span>Settings</span>
        </button>
        <button className="side-row sync-link" onClick={() => show(book.demo ? 'demo' : 'sync')}>
          <Cloud size={16} />
          <span>{syncLabel}</span>
          <ChevronRight size={13} />
        </button>
      </div>
    </aside>
  )
}
