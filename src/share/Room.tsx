import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type MutableRefObject,
} from 'react'
import { useConvexConnectionState, useMutation, useQuery } from 'convex/react'
import { useTiptapSync } from '@convex-dev/prosemirror-sync/tiptap'
import { sendableSteps } from 'prosemirror-collab'
import type { Editor } from '@tiptap/core'
import {
  ArrowLeft,
  Check,
  ChevronDown,
  Download,
  Ellipsis,
  FileText,
  ImagePlus,
  Link2,
  Link2Off,
  LogOut,
  Plus,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react'
import { api } from '../../convex/_generated/api'
import type { Id } from '../../convex/_generated/dataModel'
import { Action, Dialog, IconButton, Popover } from '../ui'
import { cleanTitle } from '../core/paths'
import { save } from '../core/transfer'
import { Blocks } from '../editor/Blocks'
import { unpack } from '../editor/extensions'
import {
  Absent,
  CopyLink,
  Feedback,
  Loader,
  ShareBoundary,
  statusMessage,
  type Me,
} from './session'
import {
  Carets,
  ink,
  useCursors,
  usePeople,
  type Page,
  type Peer,
  type Person,
  type Space,
} from './presence'
import { PageArt, ArtDialog } from './PageArt'
import type { Visit } from './Shared'
import '../workspace/workspace.css'
import '../workspace/writing.css'
import './room.css'

export default function Room({
  me,
  space,
  requested,
  visit,
}: {
  me: Me
  space: Id<'spaces'>
  requested?: string
  visit: Visit
}) {
  const value = useQuery(api.spaces.view, { space })
  if (value === undefined)
    return (
      <main className="boot">
        <Loader label="Opening workspace…" />
      </main>
    )
  if (!value)
    return (
      <Absent title="This workspace is unavailable.">
        <p>Ask its owner for a new invitation.</p>
        <a href="/app/shared">Shared workspaces</a>
      </Absent>
    )
  return <Workspace key={space} space={value} me={me} requested={requested} visit={visit} />
}

function Avatar({ person, color }: { person: Person; color: string }) {
  return (
    <span aria-hidden="true" className="peer-avatar" style={{ '--peer': color } as CSSProperties}>
      {person.name.slice(0, 1).toUpperCase()}
    </span>
  )
}
function Workspace({
  space,
  me,
  requested,
  visit,
}: {
  space: Space
  me: Me
  requested?: string
  visit: Visit
}) {
  const { people, refresh } = usePeople(space)
  const page = space.pages.find((p) => p.id === requested) ?? space.pages[0]
  const admin = space.owner === me.id
  const others = people.filter((p) => p.id !== me.id)
  const add = useMutation(api.spaces.add)
  const setCover = useMutation(api.spaces.setCover)
  const discard = useMutation(api.spaces.discard)
  const destroy = useMutation(api.spaces.destroy)
  const remove = useMutation(api.spaces.remove)
  const [open, setOpen] = useState<
    'pages' | 'options' | 'members' | 'art' | 'discard' | 'leave' | null
  >(null)
  const [error, setError] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [editor, setEditor] = useState<Editor | null>(null)
  const [saving, setSaving] = useState(false)
  const [following, watch] = useState<string>()
  const target = others.find((person) => person.id === following)
  const stop = () => watch(undefined)
  const connection = useConvexConnectionState()
  const close = () => setOpen(null)
  const connected = connection.isWebSocketConnected
  useEffect(() => {
    document.title = (page?.title ?? space.name) + ' · ' + space.name + ' · Mininote'
  }, [space.name, page?.title])
  useEffect(() => {
    setSaving(false)
    if (!editor || editor.isDestroyed) return
    const update = () => {
      if (!editor.isDestroyed) setSaving(!!sendableSteps(editor.state))
    }
    editor.on('transaction', update)
    return () => {
      editor.off('transaction', update)
    }
  }, [editor])
  async function perform(task: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await task()
      close()
    } catch (e) {
      setError(statusMessage(e))
    } finally {
      setBusy(false)
    }
  }
  function canLeave() {
    if (editor && !editor.isDestroyed && sendableSteps(editor.state)) {
      setError('Waiting for this page to sync. Keep it open or export a copy.')
      close()
      return false
    }
    return true
  }
  useEffect(() => {
    if (!following) return
    if (!target) {
      stop()
      return
    }
    const cancel = (e: KeyboardEvent) => {
      if (e.key === 'Escape') stop()
    }
    window.addEventListener('keydown', cancel)
    return () => window.removeEventListener('keydown', cancel)
  }, [following, target?.id])
  useEffect(() => {
    if (!target?.point || !page || saving) return
    if (target.point.page !== page.id) {
      if (space.pages.some((p) => p.id === target.point?.page))
        visit(space.id, target.point.page, true)
      return
    }
    if (!editor || editor.isDestroyed) return
    const frame = requestAnimationFrame(() => {
      if (editor.isDestroyed) return
      const cursor = Array.from(editor.view.dom.querySelectorAll<HTMLElement>('.co-caret')).find(
        (el) => el.dataset.person === target.id,
      )
      if (!cursor) return
      const bounds = cursor.getBoundingClientRect()
      if (bounds.top < 120 || bounds.bottom > innerHeight - 85)
        cursor.scrollIntoView({
          block: 'center',
          behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
        })
    })
    return () => cancelAnimationFrame(frame)
  }, [target?.id, target?.point?.head, target?.point?.page, editor, page?.id, saving])
  function go(id?: string) {
    stop()
    if (!canLeave()) return
    close()
    setError('')
    visit(id ? space.id : undefined, id)
  }
  function create(title = 'Untitled') {
    if (!canLeave()) return
    stop()
    void perform(async () => {
      const id = await add({ space: space.id, title })
      visit(space.id, id)
    })
  }
  function follow(value: string) {
    const target = space.pages.find(
      (p) => p.title.toLowerCase() === value.trim().replace(/\.md$/i, '').toLowerCase(),
    )
    if (target) go(target.id)
    else create(value.trim().replace(/\.md$/i, ''))
  }
  function download() {
    if (!editor || !page) return
    const content = unpack('').serialize(editor.getMarkdown())
    void save(cleanTitle(page.title) + '.md', new TextEncoder().encode(content), 'text/markdown')
    close()
  }
  return (
    <main className="workspace shared-room">
      <header className="room-bar">
        <IconButton icon={ArrowLeft} label="All shared workspaces" onClick={() => go()} />
        <div className="room-picker">
          <button
            className="room-name"
            aria-expanded={open === 'pages'}
            onClick={() => setOpen(open === 'pages' ? null : 'pages')}
          >
            <span>{space.name}</span>
            <ChevronDown size={14} />
          </button>
          {open === 'pages' && (
            <Popover close={close} className="room-pages">
              <div className="menu-heading">Pages in {space.name}</div>
              {space.pages.map((p) => (
                <Action
                  key={p.id}
                  icon={FileText}
                  className={p === page ? 'current' : ''}
                  onClick={() => go(p.id)}
                >
                  {p.title}
                  {others.some((person) => person.point?.page === p.id) && <i />}
                </Action>
              ))}
              <hr />
              <Action icon={Plus} disabled={busy || !connected} onClick={() => create()}>
                New page
              </Action>
            </Popover>
          )}
        </div>
        <span className={'room-status ' + (!connected ? 'paused' : '')} role="status">
          {!connected ? (
            'Reconnecting…'
          ) : saving ? (
            'Saving…'
          ) : (
            <>
              <Check size={13} />
              Saved
            </>
          )}
        </span>
        <div className="peer-list">
          {target && (
            <button
              className="following"
              onClick={stop}
              aria-label={'Following ' + target.name + ' · Stop following'}
            >
              <span>Following {target.name}</span>
              <X size={12} />
            </button>
          )}
          {others.slice(0, 4).map((person) => {
            const target = space.pages.find((p) => p.id === person.point?.page)
            const label =
              (person.id === following ? 'Stop following ' : 'Follow ') +
              person.name +
              (target ? ' · ' + target.title : '')
            return (
              <button
                key={person.id}
                title={label}
                aria-label={label}
                aria-pressed={person.id === following}
                onClick={() => {
                  if (person.id === following) stop()
                  else if (target && canLeave()) watch(person.id)
                  else if (!target) setOpen('members')
                }}
              >
                <Avatar person={person} color={person.color} />
              </button>
            )
          })}
          {others.length > 4 && <small>+{others.length - 4}</small>}
        </div>
        <button className="room-invite" onClick={() => setOpen('members')}>
          {admin ? <UserPlus size={16} /> : <Users size={16} />}
          {admin ? 'Invite' : 'Members'}
        </button>
        <div className="room-picker">
          <IconButton
            icon={Ellipsis}
            label="Workspace options"
            onClick={() => setOpen(open === 'options' ? null : 'options')}
          />
          {open === 'options' && (
            <Popover close={close} className="room-options">
              <Action icon={Plus} disabled={busy || !connected} onClick={() => create()}>
                New page
              </Action>
              <Action icon={Users} onClick={() => setOpen('members')}>
                Manage members
              </Action>
              {page && (
                <Action icon={ImagePlus} onClick={() => setOpen('art')}>
                  {page.cover ? 'Change cover' : 'Add cover'}
                </Action>
              )}
              {page && (
                <Action icon={Download} disabled={!editor} onClick={download}>
                  Export Markdown
                </Action>
              )}
              <hr />
              {page && (admin || me.id === page.author) && (
                <Action icon={Trash2} className="danger" onClick={() => setOpen('discard')}>
                  Delete page
                </Action>
              )}
              <Action
                icon={admin ? Trash2 : LogOut}
                className="danger"
                onClick={() => {
                  setConfirm('')
                  setOpen('leave')
                }}
              >
                {admin ? 'Delete workspace' : 'Leave workspace'}
              </Action>
            </Popover>
          )}
        </div>
      </header>
      {error && (
        <div className="room-error">
          <Feedback>{error}</Feedback>
          <IconButton icon={X} label="Dismiss" onClick={() => setError('')} />
        </div>
      )}
      {page ? (
        <div
          className="document-scroll"
          key={page.id}
          onPointerDown={stop}
          onWheel={stop}
          onKeyDown={stop}
        >
          {page.cover && <PageArt id={page.cover} />}
          <article className={'paper ' + (page.cover ? 'has-cover' : '')}>
            <h1 className="sr-only">{page.title}</h1>
            <SharedTitle page={page} editor={editor} report={setError} />
            <ShareBoundary>
              <LiveEditor
                page={page}
                space={space}
                editor={editor}
                ready={setEditor}
                others={others}
                refresh={refresh}
                follow={follow}
                report={setError}
              />
            </ShareBoundary>
          </article>
        </div>
      ) : (
        <section className="room-empty">
          <h1>Start a page</h1>
          <button className="button" onClick={() => create()}>
            <Plus />
            New page
          </button>
        </section>
      )}
      {open === 'art' && page && (
        <ArtDialog
          id={page.cover}
          close={close}
          choose={(cover) =>
            void perform(async () => {
              await setCover({ page: page.id, cover })
            })
          }
        />
      )}
      {open === 'members' && <Members space={space} people={people} me={me} close={close} />}
      {open === 'discard' && page && (
        <Dialog title="Delete shared page?" close={close}>
          <div className="form">
            <p>“{page.title}” will be deleted for every member. This can’t be undone.</p>
            <div className="form-end">
              <button className="button quiet" onClick={close}>
                Cancel
              </button>
              <button
                className="button danger-fill"
                disabled={busy}
                onClick={() =>
                  void perform(async () => {
                    await discard({ page: page.id })
                    visit(space.id, undefined, true)
                  })
                }
              >
                Delete page
              </button>
            </div>
          </div>
        </Dialog>
      )}
      {open === 'leave' && (
        <Dialog title={admin ? 'Delete workspace?' : 'Leave workspace?'} close={close}>
          <div className="form">
            {admin ? (
              <>
                <p>
                  All {space.pages.length} pages in “{space.name}” will be permanently deleted for
                  everyone.
                </p>
                <label>
                  Type {space.name} to confirm
                  <input data-focus value={confirm} onChange={(e) => setConfirm(e.target.value)} />
                </label>
              </>
            ) : (
              <p>
                You will need a new invitation to return to “{space.name}”. Your contributions will
                remain.
              </p>
            )}
            <div className="form-end">
              <button className="button quiet" onClick={close}>
                Cancel
              </button>
              <button
                className="button danger-fill"
                disabled={busy || (admin && confirm !== space.name)}
                onClick={() =>
                  void perform(async () => {
                    if (admin) await destroy({ space: space.id })
                    else await remove({ space: space.id, member: me.id })
                    visit(undefined, undefined, true)
                  })
                }
              >
                {admin ? 'Delete workspace' : 'Leave workspace'}
              </button>
            </div>
          </div>
        </Dialog>
      )}
    </main>
  )
}

function SharedTitle({
  page,
  editor,
  report,
}: {
  page: Page
  editor: Editor | null
  report: (s: string) => void
}) {
  const rename = useMutation(api.spaces.rename)
  const input = useRef<HTMLTextAreaElement>(null)
  const previous = useRef(page.title)
  function resize() {
    const target = input.current
    if (target) {
      target.style.height = 'auto'
      target.style.height = target.scrollHeight + 'px'
    }
  }
  useLayoutEffect(() => {
    const el = input.current!
    if (el !== document.activeElement) el.value = page.title
    resize()
    window.addEventListener('resize', resize)
    return () => window.removeEventListener('resize', resize)
  }, [page.title])
  return (
    <textarea
      className="note-title"
      ref={input}
      readOnly={!editor || editor.isDestroyed}
      aria-label="Shared page title"
      defaultValue={page.title}
      rows={1}
      placeholder="Untitled"
      maxLength={120}
      onInput={resize}
      onFocus={(e) => {
        previous.current = page.title
        if (page.title === 'Untitled') e.target.select()
      }}
      onBlur={async (e) => {
        const title = e.currentTarget.value.trim()
        if (!title || title === previous.current) {
          e.currentTarget.value = page.title
          resize()
          return
        }
        try {
          await rename({ page: page.id, title, previous: previous.current })
        } catch (e) {
          report(statusMessage(e))
          if (input.current) {
            input.current.value = page.title
            resize()
          }
        }
      }}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return
        if (
          e.key === 'Enter' ||
          (e.key === 'ArrowDown' && e.currentTarget.selectionStart === e.currentTarget.value.length)
        ) {
          e.preventDefault()
          if (editor && !editor.isDestroyed) {
            editor.commands.setTextSelection(1)
            editor.view.focus()
          }
        }
        if (e.key === 'Escape') {
          e.currentTarget.value = page.title
          e.currentTarget.blur()
        }
      }}
    />
  )
}

function LiveEditor({
  page,
  space,
  editor,
  ready,
  others,
  refresh,
  follow,
  report,
}: {
  page: Page
  space: Space
  editor: Editor | null
  ready: (ed: Editor | null) => void
  others: Peer[]
  refresh: MutableRefObject<() => void>
  follow: (name: string) => void
  report: (s: string) => void
}) {
  const sync = useTiptapSync(api.sync, page.id, {
    onSyncError: () =>
      report('Sync was interrupted. Check your connection or export this page before leaving.'),
  })
  useCursors(editor, page.id, others, refresh)
  if (sync.isLoading) return <Loader label="Opening page…" />
  if (!sync.initialContent) return <Feedback>This page is unavailable.</Feedback>
  const notes = space.pages.map((p) => ({ id: p.id, path: p.title + '.md', text: '', modified: 0 }))
  return (
    <Blocks
      text=""
      onEdit={() => {}}
      onReady={ready}
      notes={notes}
      follow={follow}
      error={(e) => report(statusMessage(e))}
      shared={{ content: sync.initialContent, extensions: [sync.extension, Carets] }}
    />
  )
}
function Members({
  space,
  people,
  me,
  close,
}: {
  space: Space
  people: Peer[]
  me: Me
  close: () => void
}) {
  const invite = useMutation(api.spaces.setInvite)
  const remove = useMutation(api.spaces.remove)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState('')
  const admin = space.owner === me.id
  async function run(task: () => Promise<unknown>) {
    setBusy(true)
    setError('')
    try {
      await task()
      setConfirm('')
    } catch (e) {
      setError(statusMessage(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog
      title={admin ? 'Invite to ' + space.name : 'Members'}
      close={close}
      className="share-dialog space-members"
    >
      {admin && (
        <>
          <p>
            Anyone with this link can join and edit every page in this workspace. Your private vault
            stays separate.
          </p>
          <div className="share-links">
            {space.invite ? (
              <>
                <CopyLink
                  url={location.origin + '/app/join#' + space.invite}
                  label="Copy invitation"
                />
                <button
                  className="button quiet"
                  disabled={busy}
                  onClick={() => void run(() => invite({ space: space.id, enabled: false }))}
                >
                  <Link2Off />
                  Turn off link
                </button>
              </>
            ) : (
              <button
                className="button primary"
                disabled={busy}
                onClick={() => void run(() => invite({ space: space.id, enabled: true }))}
              >
                <Link2 />
                Create invite link
              </button>
            )}
          </div>
        </>
      )}
      <div className="share-label">Members · {space.members.length}</div>
      {space.members.map((m) => (
        <div key={m.id} className="share-line">
          <Avatar person={m} color={ink(space, m)} />
          <span>
            {m.name}
            {m.id === me.id ? ' (you)' : ''}
            <small>{people.some((p) => p.id === m.id) ? 'Online' : 'Offline'}</small>
          </span>
          {confirm === m.id ? (
            <>
              <button
                className="button quiet danger"
                disabled={busy}
                onClick={() => void run(() => remove({ space: space.id, member: m.id }))}
              >
                Remove
              </button>
              <IconButton icon={X} label="Cancel" onClick={() => setConfirm('')} />
            </>
          ) : (
            <>
              <small>{m.id === space.owner ? 'Owner' : 'Editor'}</small>
              {admin && m.id !== me.id && (
                <IconButton icon={X} label={'Remove ' + m.name} onClick={() => setConfirm(m.id)} />
              )}
            </>
          )}
        </div>
      ))}
      {confirm && <p>Removing this member also turns off the current invitation.</p>}
      {error && <Feedback>{error}</Feedback>}
    </Dialog>
  )
}
