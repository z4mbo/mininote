import { useEffect, useMemo, useRef, useState, type DragEvent, type KeyboardEvent } from 'react'
import {
  BookMarked,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  Cloud,
  FileText,
  FolderClosed,
  FolderOpen,
  FolderPlus,
  Hash,
  Pin,
  PinOff,
  Plus,
  Search,
  Settings2,
  SquarePen,
  Star,
  Trash2,
  Users,
  X,
} from 'lucide-react'
import { desktop } from '../core/disk'
import { IconButton, mod, external } from '../ui'
import { basename, dirname, isTex, title } from '../core/paths'
import { hasPassages } from '../core/quotes'
import { organize, tagsOf } from '../core/search'
import type { Note, Snapshot } from '../core/model'
import type { WorkspaceActions } from './types'
import { Artwork } from './Covers'
import { NoteRows } from './NoteRows'

export function NoteIcon({ n }: { n: Note }) {
  return (
    <i className={'note-stamp' + (n.cover ? ' illustrated' : '')} aria-hidden="true">
      {n.cover ? (
        <Artwork id={n.cover} y={n.coverY} thumb />
      ) : isTex(n.path) ? (
        <span>∑</span>
      ) : (
        <FileText size={16} />
      )}
    </i>
  )
}

type Props = WorkspaceActions & {
  state: Snapshot
  collapse: () => void
  today: () => void
  syncLabel: string
  graph: boolean
  pinned: boolean
  drawer: boolean
  pin: () => void
}
const views = ['Folders', 'Recent', 'Tags', 'Favorites'] as const
const byDate = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
})
const byTime = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' })
function dateGroup(timestamp: number, now: number) {
  const d = new Date(now)
  if (timestamp >= d.setHours(0, 0, 0, 0)) return 'Today'
  if (timestamp >= d.setDate(d.getDate() - 1)) return 'Yesterday'
  return (
    byDate.format(timestamp) +
    (new Date(timestamp).getFullYear() === new Date(now).getFullYear()
      ? ''
      : ' ' + new Date(timestamp).getFullYear())
  )
}

function moveCursor(e: KeyboardEvent<HTMLElement>) {
  if (e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return
  const key = e.key
  if (!['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(key)) return
  const buttons = Array.from(
    e.currentTarget.querySelectorAll<HTMLButtonElement>('button[data-nav]'),
  )
  const current = buttons.indexOf(e.target as HTMLButtonElement)
  if (current < 0) return
  e.preventDefault()
  const b = buttons[current]
  const expanded = b.getAttribute('aria-expanded')
  if (
    (key === 'ArrowLeft' && expanded === 'true') ||
    (key === 'ArrowRight' && expanded === 'false')
  ) {
    b.click()
    return
  }
  if (key === 'ArrowLeft') {
    const parent = b
      .closest('[data-branch]')
      ?.parentElement?.closest('[data-branch]')
      ?.querySelector<HTMLButtonElement>('button[data-nav]')
    parent?.focus()
    return
  }
  if (key === 'ArrowRight' && expanded == null) return
  const next =
    key === 'Home' ? 0 : key === 'End' ? buttons.length - 1 : current + (key === 'ArrowUp' ? -1 : 1)
  buttons[next]?.focus()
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
  drawer,
  pin,
}: Props) {
  const side = useRef<HTMLElement>(null)
  const [present, setPresent] = useState(false)
  const [view, setView] = useState<(typeof views)[number]>('Folders')
  const [closed, setClosed] = useState<Set<string>>(() => {
    const initial = new Set(['Journal', 'Study', 'Templates', 'Connections'])
    if (state.notes.length > 180)
      for (const n of state.notes) {
        let path = dirname(n.path)
        while (path && !initial.has(path)) {
          initial.add(path)
          path = dirname(path)
        }
      }
    return initial
  })
  const [seeTags, setSeeTags] = useState<Set<string>>(() => new Set())
  const [drop, setDrop] = useState<string | null>(null)
  const shown = drawer || pinned
  const { active, vault } = state
  const activePath = state.notes.find((n) => n.id === active)?.path
  const notes = useMemo(
    () => (shown || present ? state.notes.filter((n) => !n.trashed) : []),
    [shown, present, state.notes],
  )
  const collected = useMemo(() => hasPassages(notes), [notes])
  const folders = useMemo(
    () => organize(view === 'Folders' ? notes : [], vault.folders),
    [view, notes, vault.folders],
  )
  const favoritesList = useMemo(
    () => notes.filter((n) => n.favorite).sort((a, b) => a.path.localeCompare(b.path)),
    [notes],
  )
  const tagList = useMemo(() => {
    const map = new Map<string, Note[]>()
    if (view === 'Tags')
      for (const note of notes)
        for (const tag of tagsOf(note)) {
          const group = map.get(tag) ?? []
          group.push(note)
          map.set(tag, group)
        }
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b))
  }, [notes, view])
  const recents = useMemo(() => {
    const groups = new Map<string, Note[]>()
    if (view === 'Recent') {
      const now = Date.now()
      const ordered = [...notes].sort((a, b) => b.modified - a.modified)
      for (const note of ordered.slice(0, 80)) {
        const name = dateGroup(note.modified, now)
        const group = groups.get(name) ?? []
        group.push(note)
        groups.set(name, group)
      }
    }
    return [...groups.entries()]
  }, [notes, view])

  // Release the potentially large tree once the closing transition finishes.
  useEffect(() => {
    if (shown) {
      setPresent(true)
      return
    }
    const timer = setTimeout(() => setPresent(false), 300)
    return () => clearTimeout(timer)
  }, [shown])
  useEffect(() => {
    if (!activePath) return
    setClosed((previous) => {
      const next = new Set(previous)
      let path = dirname(activePath)
      while (path) {
        next.delete(path)
        path = dirname(path)
      }
      return next
    })
  }, [activePath])
  useEffect(() => {
    if (!drawer) return
    const panel = side.current
    const button =
      panel?.querySelector<HTMLButtonElement>('[aria-current=page]') ??
      panel?.querySelector<HTMLButtonElement>('.vault-switch')
    // Keep the keyboard in the drawer without moving the editor underneath it.
    if (document.activeElement?.matches(':focus-visible')) button?.focus({ preventScroll: true })
    const cursor = panel?.querySelector<HTMLButtonElement>('.folder-tree [aria-current=page]')
    if (cursor) cursor.scrollIntoView({ block: 'nearest', behavior: 'instant' })
  }, [drawer])
  function toggle(path: string, tags = false) {
    const next = new Set(tags ? seeTags : closed)
    if (next.has(path)) next.delete(path)
    else next.add(path)
    if (tags) setSeeTags(next)
    else setClosed(next)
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
  function row(n: Note, detail?: 'recent') {
    const selected = !graph && n.id === active
    return (
      <button
        data-nav
        data-branch
        className={
          'side-row note-row' + (selected ? ' selected' : '') + (detail ? ' row-' + detail : '')
        }
        key={n.id}
        aria-current={selected ? 'page' : undefined}
        title={n.path}
        onClick={() => open(n.id)}
        draggable
        onDragStart={(e) => {
          e.dataTransfer.setData('application/x-mininote', n.id)
          e.dataTransfer.effectAllowed = 'move'
        }}
      >
        <NoteIcon n={n} />
        <span>
          {title(n.path)}
          {detail === 'recent' && <small>{dirname(n.path) || vault.name}</small>}
        </span>
        {detail !== 'recent' && n.favorite && (
          <Star className="page-star" size={12} aria-label="Favorite" />
        )}
        {detail === 'recent' && (
          <time dateTime={new Date(n.modified).toISOString()}>{byTime.format(n.modified)}</time>
        )}
      </button>
    )
  }
  function branch(path: string, depth = 0): React.ReactNode {
    const group = folders.get(path)
    if (!group) return null
    return (
      <>
        {group.folders.map((folder) => {
          const isClosed = closed.has(folder)
          const Icon = isClosed ? FolderClosed : FolderOpen
          return (
            <div key={folder} className="folder-branch" data-branch>
              <div
                className={'folder-line' + (drop === folder ? ' over' : '')}
                {...dropTarget(folder)}
              >
                <button
                  type="button"
                  className="side-row folder-row"
                  data-nav
                  aria-expanded={!isClosed}
                  onClick={() => toggle(folder)}
                  title={folder}
                >
                  <ChevronRight className="fold-mark" size={13} />
                  <Icon size={16} />
                  <span>{basename(folder)}</span>
                  <small aria-hidden="true">{folders.get(folder)?.count}</small>
                </button>
                <IconButton
                  icon={Plus}
                  size={15}
                  label={'Add note to ' + folder}
                  onClick={() => create(folder)}
                />
              </div>
              {!isClosed && (
                <div className={depth < 5 ? 'folder-children' : 'deep-children'}>
                  {branch(folder, depth + 1)}
                </div>
              )}
            </div>
          )
        })}
        <NoteRows files={group.files} selected={active ?? undefined} render={(n) => row(n)} />
      </>
    )
  }
  function shared() {
    if (desktop) safe(() => external('https://mininote.imbored.fun/app/shared'))
    else
      safe(() =>
        book.flush().then(() => {
          if (!book.state().error) location.assign('/app/shared')
        }),
      )
  }
  return (
    <aside ref={side} className="sidebar" aria-label="Notebook sidebar" inert={!shown}>
      <div className="side-head">
        <button
          className="vault-switch"
          aria-label={'Vault menu, ' + vault.name}
          onClick={() => show(book.demo ? 'demo' : 'vaults')}
        >
          <span>{vault.name}</span>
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
        <button className="library-find" onClick={() => show('search')}>
          <Search size={16} />
          <span>Find a note</span>
          <kbd aria-hidden="true">{mod}K</kbd>
        </button>
        <div className="quick-create">
          <button onClick={() => create()}>
            <SquarePen size={15} />
            New note
          </button>
          <button onClick={today}>
            <CalendarDays size={15} />
            Today
          </button>
          <IconButton
            className="calendar-open"
            label="Calendar"
            icon={ChevronDown}
            size={15}
            onClick={() => show('calendar')}
          />
        </div>
        {collected && (
          <button
            className="open-passages"
            aria-label="Saved passages"
            onClick={() => show('passages')}
          >
            <BookMarked size={15} />
            <span>Saved passages</span>
          </button>
        )}
      </div>
      <nav className="side-nav" aria-label="Notes" onKeyDown={moveCursor}>
        <div className={'index-tabs' + (drop === '' ? ' over' : '')} {...dropTarget('')}>
          {views.map((name) => (
            <button
              key={name}
              type="button"
              aria-pressed={view === name}
              aria-label={name}
              title={name}
              onClick={() => setView(name)}
            >
              {name === 'Favorites' ? <Star size={15} /> : name}
            </button>
          ))}
          {view === 'Folders' && (
            <div>
              <IconButton
                icon={FolderPlus}
                label="New folder"
                size={15}
                onClick={() => show('newFolder')}
              />
              <IconButton
                icon={Plus}
                label="New note at root"
                size={16}
                onClick={() => create('')}
              />
            </div>
          )}
        </div>
        <div key={view} className="index-content">
          {view === 'Favorites' &&
            (favoritesList.length ? (
              <NoteRows
                files={favoritesList}
                selected={active ?? undefined}
                render={(n) => row(n, 'recent')}
              />
            ) : (
              <p className="empty-sidebar">
                Choose “Add favorite” in a note’s menu to keep it here.
              </p>
            ))}
          {view === 'Folders' && <div className="folder-tree">{branch('')}</div>}
          {view === 'Recent' &&
            recents.map(([date, items]) => (
              <section key={date}>
                <h3>{date}</h3>
                {items.map((n) => row(n, 'recent'))}
              </section>
            ))}
          {view === 'Tags' &&
            (tagList.length ? (
              tagList.map(([tag, items]) => (
                <section key={tag} data-branch>
                  <button
                    className="side-row tag-row"
                    data-nav
                    aria-expanded={seeTags.has(tag)}
                    onClick={() => toggle(tag, true)}
                  >
                    <Hash size={14} />
                    <span>{tag}</span>
                    <small>{items.length}</small>
                    <ChevronRight size={13} className="fold-mark" />
                  </button>
                  {seeTags.has(tag) && (
                    <div className="folder-children">
                      <NoteRows files={items} render={(n) => row(n)} />
                    </div>
                  )}
                </section>
              ))
            ) : (
              <p className="empty-sidebar">Write #tags in a note to collect related pages here.</p>
            ))}
          {!notes.length && (view === 'Folders' || view === 'Recent') && (
            <button className="empty-sidebar" onClick={() => create()}>
              Create your first note
            </button>
          )}
        </div>
      </nav>
      <div className="side-footer">
        {!book.demo && (
          <button
            className="shared-link"
            title="Shared workspaces"
            aria-label="Shared workspaces"
            onClick={shared}
          >
            <Users size={16} />
            <span>Shared</span>
          </button>
        )}
        <IconButton label="Trash" icon={Trash2} size={16} onClick={() => show('trash')} />
        <IconButton label="Settings" icon={Settings2} size={16} onClick={() => show('settings')} />
        <button
          title={syncLabel}
          className="sync-link"
          onClick={() => show(book.demo ? 'demo' : 'sync')}
        >
          <Cloud size={16} />
          <span>{syncLabel}</span>
          <ChevronRight size={13} />
        </button>
      </div>
    </aside>
  )
}
