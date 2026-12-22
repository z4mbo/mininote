import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type KeyboardEvent,
  type ReactNode,
} from 'react'
import {
  BookMarked,
  Check,
  ChevronDown,
  ChevronRight,
  Cloud,
  Ellipsis,
  FileText,
  Hash,
  Plus,
  Settings2,
  SquarePen,
  Star,
  Trash2,
  Users,
} from 'lucide-react'
import { desktop } from '../core/disk'
import { Action, IconButton, Popover, mod, external } from '../ui'
import { basename, dirname, isTex, title } from '../core/paths'
import { hasPassages } from '../core/quotes'
import { organize, tagsOf } from '../core/search'
import type { Note, Snapshot } from '../core/model'
import type { Panel, WorkspaceActions } from './types'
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

type Place = 'Page' | 'Graph' | 'Study'
type Props = WorkspaceActions & {
  state: Snapshot
  today: () => void
  place: Place
  go: (place: Place) => void
  syncLabel: string
  alert: boolean
  shown: boolean
  alone: boolean
}
const views = ['Folders', 'Recent', 'Tags', 'Favorites'] as const
const byDate = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
})
const byDay = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' })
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
    e.currentTarget.querySelectorAll<HTMLButtonElement>('button[data-nav]:not([inert] *)'),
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
  open,
  create,
  show,
  today,
  safe,
  syncLabel,
  alert,
  place,
  go,
  shown,
  alone,
}: Props) {
  const side = useRef<HTMLDivElement>(null)
  const day = byDay.format(new Date())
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
  // The folder or tag a person has just opened or closed, while it unfolds.
  const [fold, setFold] = useState<{ path: string }>()
  const [drop, setDrop] = useState<string | null>(null)
  const [menu, setMenu] = useState<'view' | 'more'>()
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
    const timer = setTimeout(() => setPresent(false), 620)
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
    if (!shown) return
    const panel = side.current
    const button =
      panel?.querySelector<HTMLButtonElement>('[aria-current=page]') ??
      panel?.querySelector<HTMLButtonElement>('.vault-switch')
    // Keep the keyboard in the sidebar without moving the editor underneath it.
    if (document.activeElement?.matches(':focus-visible')) button?.focus({ preventScroll: true })
    const cursor = panel?.querySelector<HTMLButtonElement>('.folder-tree [aria-current=page]')
    if (cursor) cursor.scrollIntoView({ block: 'nearest', behavior: 'instant' })
  }, [shown])
  useEffect(() => {
    if (!fold) return
    const timer = setTimeout(() => setFold(undefined), 360)
    return () => clearTimeout(timer)
  }, [fold])
  function toggleMenu(name: 'view' | 'more') {
    setMenu(menu === name ? undefined : name)
  }
  function pick(panel: Panel) {
    setMenu(undefined)
    show(panel)
  }
  function toggle(path: string, tags = false) {
    const next = new Set(tags ? seeTags : closed)
    if (next.has(path)) next.delete(path)
    else next.add(path)
    if (tags) setSeeTags(next)
    else setClosed(next)
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) setFold({ path })
  }
  // A closing folder keeps its pages until it has folded away.
  function children(path: string, open: boolean, deep: boolean, pages: () => ReactNode) {
    const moving = fold?.path === path
    return (
      (open || moving) && (
        <div
          className={
            (deep ? 'deep-children' : 'folder-children') +
            (moving ? (open ? ' unfolding' : ' folding') : '')
          }
          inert={!open}
        >
          {pages()}
        </div>
      )
    )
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
    const selected = place === 'Page' && n.id === active
    const line = (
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
        {(detail || isTex(n.path)) && <NoteIcon n={n} />}
        <span>
          {title(n.path)}
          {detail === 'recent' && <small>{dirname(n.path) || vault.name}</small>}
        </span>
        {detail !== 'recent' && n.favorite && !selected && (
          <Star className="page-star" size={12} aria-label="Favorite" />
        )}
        {detail === 'recent' && (
          <time dateTime={new Date(n.modified).toISOString()}>{byTime.format(n.modified)}</time>
        )}
      </button>
    )
    if (detail) return line
    // The open page carries its own star, so a finger can reach it too.
    return (
      <div className="note-line" key={n.id}>
        {line}
        {selected && (
          <IconButton
            icon={Star}
            size={15}
            className="pin"
            label="Favorite"
            aria-pressed={!!n.favorite}
            onClick={() => safe(() => book.favorite(n))}
          />
        )}
      </div>
    )
  }
  function branch(path: string, depth = 0): ReactNode {
    const group = folders.get(path)
    if (!group) return null
    return (
      <>
        {group.folders.map((folder) => {
          const isClosed = closed.has(folder)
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
                  <span>{basename(folder)}</span>
                  <small aria-hidden="true">{folders.get(folder)?.count}</small>
                </button>
                <IconButton
                  icon={Plus}
                  size={14}
                  label={'Add note to ' + folder}
                  onClick={() => create(folder)}
                />
              </div>
              {children(folder, !isClosed, depth >= 5, () => branch(folder, depth + 1))}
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
    <div
      ref={side}
      className="sidebar"
      // While the page is out of reach, this is what the window is about.
      role={alone ? 'main' : 'complementary'}
      aria-label="Notebook sidebar"
      inert={!shown}
    >
      {alone && <h1 className="sr-only">Notes</h1>}
      <div className="side-head">
        <button
          className="vault-switch"
          aria-label={'Vault menu, ' + vault.name}
          onClick={() => show(book.demo ? 'demo' : 'vaults')}
        >
          <span>{vault.name}</span>
          <ChevronDown size={14} />
        </button>
        <IconButton icon={SquarePen} label="New note" onClick={() => create()} size={17} />
      </div>
      <div className="side-actions">
        <button className="side-place" onClick={() => show('search')}>
          Search
          <kbd aria-hidden="true">{mod}K</kbd>
        </button>
        <div className="side-day">
          <button className="side-place" onClick={today}>
            Today
          </button>
          <button aria-label={'Calendar, ' + day} title="Calendar" onClick={() => show('calendar')}>
            <small>{day}</small>
          </button>
        </div>
      </div>
      <div className={'index-head' + (drop === '' ? ' over' : '')} {...dropTarget('')}>
        <button
          className="index-view"
          aria-label={'Arrange notes, ' + view}
          aria-expanded={menu === 'view'}
          onClick={() => toggleMenu('view')}
        >
          {view}
          <ChevronDown size={12} />
        </button>
        {menu === 'view' && (
          <Popover className="side-menu" close={() => setMenu(undefined)}>
            {views.map((name) => (
              <button
                key={name}
                type="button"
                className="action"
                aria-pressed={view === name}
                onClick={() => {
                  setView(name)
                  setMenu(undefined)
                }}
              >
                <span>{name}</span>
                {view === name && <Check size={14} />}
              </button>
            ))}
            <hr />
            <button type="button" className="action" onClick={() => pick('newFolder')}>
              <span>New folder</span>
            </button>
          </Popover>
        )}
      </div>
      <nav className="side-nav" aria-label="Notes" onKeyDown={moveCursor}>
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
                Star the open note, here or in its menu, to keep it close.
              </p>
            ))}
          {view === 'Folders' && <div className="folder-tree">{branch('')}</div>}
          {view === 'Recent' &&
            recents.map(([date, items]) => (
              <section key={date}>
                <h2>{date}</h2>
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
                  {children(tag, seeTags.has(tag), false, () => (
                    <NoteRows files={items} render={(n) => row(n)} />
                  ))}
                </section>
              ))
            ) : (
              <p className="empty-sidebar">Write #tags in a note to collect related notes here.</p>
            ))}
          {!notes.length && (view === 'Folders' || view === 'Recent') && (
            <button className="empty-sidebar" onClick={() => create()}>
              Create your first note
            </button>
          )}
        </div>
      </nav>
      <div className="side-footer">
        {(['Page', 'Graph', 'Study'] as const).map((name) => (
          <button
            key={name}
            className="side-view"
            aria-current={place === name ? 'true' : undefined}
            onClick={() => go(name)}
          >
            {name}
          </button>
        ))}
        <button
          className={'icon-button side-more' + (alert ? ' alert' : '')}
          aria-label="More"
          title={'More · ' + syncLabel}
          aria-expanded={menu === 'more'}
          onClick={() => toggleMenu('more')}
        >
          <Ellipsis size={17} />
        </button>
        {menu === 'more' && (
          <Popover className="side-menu" close={() => setMenu(undefined)}>
            {collected && (
              <Action icon={BookMarked} onClick={() => pick('passages')}>
                Saved passages
              </Action>
            )}
            {!book.demo && (
              <Action icon={Users} onClick={shared}>
                Shared workspaces
              </Action>
            )}
            <Action icon={Trash2} onClick={() => pick('trash')}>
              Trash
            </Action>
            <Action icon={Settings2} onClick={() => pick('settings')}>
              Settings
            </Action>
            <hr />
            <Action
              icon={Cloud}
              className={'sync-link' + (alert ? ' alert' : '')}
              onClick={() => pick(book.demo ? 'demo' : 'sync')}
            >
              {syncLabel}
            </Action>
          </Popover>
        )}
      </div>
    </div>
  )
}
