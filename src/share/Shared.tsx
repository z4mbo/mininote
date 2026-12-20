import { lazy, Suspense, useEffect, useState } from 'react'
import { useMutation, useQuery } from 'convex/react'
import {
  ArrowLeft,
  ArrowUpRight,
  ChevronRight,
  Copy,
  FileText,
  Globe2,
  LockKeyhole,
  Plus,
  Users,
} from 'lucide-react'
import { api } from '../../convex/_generated/api'
import type { Id } from '../../convex/_generated/dataModel'
import { Brand, Dialog, IconButton } from '../ui'
import {
  Account,
  Feedback,
  Loader,
  Login,
  Profile,
  statusMessage,
  useAccount,
  usePageTheme,
  type Me,
} from './session'

const Room = lazy(() => import('./Room'))
export type Visit = (space?: string, page?: string, replace?: boolean) => void
export default function Shared() {
  usePageTheme()
  return (
    <Account>
      <Route />
    </Account>
  )
}
function Route() {
  const me = useAccount()
  const [path, setPath] = useState(location.pathname)
  const invite = path.startsWith('/app/join') ? location.hash.slice(1) : undefined
  const [, , , space, page] = path.split('/')
  const visit: Visit = (space, page, replace = false) => {
    const next = '/app/shared' + (space ? '/' + space : '') + (page ? '/' + page : '')
    if (next === location.pathname) return
    if (replace) history.replaceState(null, '', next)
    else history.pushState(null, '', next)
    setPath(next)
  }
  useEffect(() => {
    function update() {
      setPath(location.pathname)
    }
    window.addEventListener('popstate', update)
    return () => window.removeEventListener('popstate', update)
  }, [])
  useEffect(() => {
    document.title =
      invite !== undefined ? 'Workspace invite · Mininote' : 'Shared workspaces · Mininote'
  }, [path, invite])
  if (me === undefined)
    return (
      <main className="boot">
        <Loader />
      </main>
    )
  if (me && space && /^[a-z0-9]{20,55}$/.test(space))
    return (
      <Suspense
        fallback={
          <main className="boot">
            <Loader />
          </main>
        }
      >
        <Room me={me} space={space as Id<'spaces'>} requested={page} visit={visit} />
      </Suspense>
    )
  return (
    <main className={'shared-home ' + (!me || invite !== undefined ? 'is-signin' : '')}>
      <header>
        <a href="/app">
          <ArrowLeft size={16} />
          Your notes
        </a>
        <a href="/">
          <Brand />
        </a>
      </header>
      {invite !== undefined ? (
        <Join invite={invite} me={me} visit={visit} />
      ) : me ? (
        <Hub me={me} visit={visit} />
      ) : (
        <section className="shared-welcome">
          <h1>Write together.</h1>
          <p>
            Create a shared workspace or manage published pages. Your private notes stay on your
            device.
          </p>
          <Login />
        </section>
      )}
    </main>
  )
}
function Join({ invite, me, visit }: { invite: string; me: Me | null; visit: Visit }) {
  const join = useMutation(api.spaces.join)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  return (
    <section className="shared-welcome">
      <h1>You’re invited.</h1>
      <p>
        Join a shared workspace to read and edit its pages together. Members see your username,
        presence and cursor. Your personal vault stays separate.
      </p>
      {!/^[a-f0-9]{64}$/.test(invite) ? (
        <Feedback>This invitation is incomplete. Ask the owner for a new link.</Feedback>
      ) : me ? (
        <button
          className="button primary"
          disabled={busy}
          onClick={async () => {
            setBusy(true)
            setError('')
            try {
              const id = await join({ invite })
              visit(id, undefined, true)
            } catch (e) {
              setError(statusMessage(e))
            } finally {
              setBusy(false)
            }
          }}
        >
          <Users />
          Join as {me.name}
        </button>
      ) : (
        <Login />
      )}
      {error && <Feedback>{error}</Feedback>}
    </section>
  )
}

function Hub({ me, visit }: { me: Me; visit: Visit }) {
  const spaces = useQuery(api.spaces.mine, {})
  const publications = useQuery(api.publications.mine, {})
  const create = useMutation(api.spaces.create)
  const revoke = useMutation(api.publications.revoke)
  const [dialog, setDialog] = useState<'new' | 'account' | 'revoke' | null>(null)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [selected, setSelected] = useState('')
  const [copied, setCopied] = useState('')
  const close = () => {
    setDialog(null)
    setError('')
  }
  const target = publications?.find((p) => p.slug === selected)
  async function run(action: () => Promise<void>) {
    setError('')
    setBusy(true)
    try {
      await action()
      close()
    } catch (e) {
      setError(statusMessage(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="shared-index">
      <div className="hub-head">
        <h1>Shared spaces</h1>
        <button className="button quiet" onClick={() => setDialog('account')}>
          @{me.name}
          <ChevronRight />
        </button>
      </div>
      <div className="hub-group">
        <div className="hub-heading">
          <h2>
            <Users size={17} />
            Workspaces
          </h2>
          <button className="button primary" onClick={() => setDialog('new')}>
            <Plus />
            New workspace
          </button>
        </div>
        {spaces === undefined ? (
          <Loader />
        ) : spaces.length ? (
          spaces.map((s) => (
            <button key={s.id} className="share-option" onClick={() => visit(s.id)}>
              <span>{s.name}</span>
              <small>{s.owner === me.id ? 'Owner' : 'Editor'}</small>
              <ChevronRight size={16} />
            </button>
          ))
        ) : (
          <p>
            Start a workspace, then invite people to edit with you. Only pages you create or copy
            there are shared.
          </p>
        )}
      </div>
      <div className="hub-group">
        <div className="hub-heading">
          <h2>
            <Globe2 size={17} />
            Published pages
          </h2>
        </div>
        {publications === undefined ? (
          <Loader />
        ) : publications.length ? (
          publications.map((item) => (
            <div key={item.slug} className="share-line">
              <FileText size={16} />
              <a href={'/s/' + item.slug} target="_blank" rel="noopener noreferrer">
                {item.title}
                <ArrowUpRight size={14} />
              </a>
              {copied === item.slug ? (
                <span role="status" className="hub-copied">
                  Copied
                </span>
              ) : (
                <IconButton
                  icon={Copy}
                  label={'Copy link to ' + item.title}
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(location.origin + '/s/' + item.slug)
                      setCopied(item.slug)
                      setTimeout(() => setCopied(''), 1800)
                    } catch {
                      location.assign('/s/' + item.slug)
                    }
                  }}
                />
              )}
              <button
                className="button quiet"
                onClick={() => {
                  setSelected(item.slug)
                  setDialog('revoke')
                }}
              >
                Unpublish
              </button>
            </div>
          ))
        ) : (
          <p>
            Open a personal note, choose Share from its menu and publish a read-only copy. You can
            turn its link off here.
          </p>
        )}
      </div>
      {dialog === 'account' && (
        <Dialog title="Your account" close={close} className="share-dialog">
          <Profile me={me} />
        </Dialog>
      )}
      {dialog === 'new' && (
        <Dialog title="New workspace" close={close} className="share-dialog">
          <form
            className="form"
            onSubmit={(e) => {
              e.preventDefault()
              void run(async () => {
                visit(await create({ name: name.trim() }))
              })
            }}
          >
            <label>
              Workspace name
              <input
                data-focus
                required
                maxLength={64}
                placeholder="e.g. Studio notebook"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <p>This creates one blank page. You decide who can join.</p>
            {error && <Feedback>{error}</Feedback>}
            <div className="form-end">
              <button className="button primary" disabled={busy || !name.trim()}>
                Create workspace
              </button>
            </div>
          </form>
        </Dialog>
      )}
      {dialog === 'revoke' && target && (
        <Dialog title="Unpublish page?" close={close} className="share-dialog">
          <div className="form">
            <p>Readers will lose access to “{target.title}”. Your original note is unchanged.</p>
            {error && <Feedback>{error}</Feedback>}
            <div className="form-end">
              <button className="button quiet" onClick={close}>
                Cancel
              </button>
              <button
                className="button danger-fill"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    await revoke({ slug: target.slug })
                  })
                }
              >
                <LockKeyhole />
                Turn off link
              </button>
            </div>
          </div>
        </Dialog>
      )}
    </div>
  )
}
