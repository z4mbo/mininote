import { useState } from 'react'
import { useMutation, useQuery } from 'convex/react'
import type { Editor } from '@tiptap/core'
import {
  ArrowUpRight,
  ChevronRight,
  ArrowRight,
  Globe2,
  LockKeyhole,
  Plus,
  Users,
} from 'lucide-react'
import { api } from '../../convex/_generated/api'
import type { Note } from '../core/model'
import { title, isTex } from '../core/paths'
import { collection } from '../core/covers'
import { ReviewCopy, type Destination } from './ReviewCopy'
import type { Edition } from './changes'
import { Artwork } from '../workspace/Covers'
import { Bookplate } from '../workspace/Bookplate'
import { Dialog } from '../ui'
import {
  Account,
  CopyLink,
  Feedback,
  Loader,
  Login,
  Profile,
  statusMessage,
  useAccount,
} from './session'

type Props = { note: Note; editor: Editor | null; close: () => void; flush: () => Promise<unknown> }
type Tab = 'publish' | 'collaborate' | 'account'
export default function ShareDialog(props: Props) {
  return (
    <Dialog title="Share" close={props.close} className="share-dialog">
      <Account>
        <Share {...props} />
      </Account>
    </Dialog>
  )
}
function Share({ note, editor, flush }: Props) {
  const me = useAccount()
  const [tab, setTab] = useState<Tab>('publish')
  const [error, setError] = useState('')
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [name, setName] = useState('')
  const [updated, setUpdated] = useState(false)
  const list = useQuery(api.publications.mine, me && tab === 'publish' ? {} : 'skip')
  const spaces = useQuery(api.spaces.mine, me && tab === 'collaborate' ? {} : 'skip')
  const publish = useMutation(api.publications.publish)
  const revoke = useMutation(api.publications.revoke)
  const create = useMutation(api.spaces.create)
  const add = useMutation(api.spaces.add)
  const current = list?.find((row) => row.source === note.id)
  const headline = title(note.path)
  const format = isTex(note.path) ? 'tex' : 'md'
  const [destination, setDestination] = useState<Destination>()
  const original = useQuery(
    api.publications.read,
    me && destination?.type === 'publish' && destination.previous
      ? { slug: destination.previous.slug }
      : 'skip',
  )
  const cover = collection.find((c) => c.id === note.cover)?.id
  const canCopy = !!editor && !editor.isDestroyed && !!editor.markdown && format === 'md'
  const url = current ? location.origin + '/s/' + current.slug : ''
  async function run(action: () => Promise<unknown>) {
    if (busy) return
    setError('')
    setBusy(true)
    try {
      await action()
      setConfirm(false)
    } catch (error) {
      setError(statusMessage(error))
    } finally {
      setBusy(false)
    }
  }
  async function visit(id?: string, page?: string) {
    await flush()
    location.assign('/app/shared' + (id ? '/' + id : '') + (page ? '/' + page : ''))
  }
  function review(target?: Destination) {
    setError('')
    setDestination(target)
  }
  function send(copy: Edition) {
    if (!destination) return
    void run(async () => {
      if (destination.type === 'publish') {
        await publish({ source: note.id, format, ...copy, previous: destination.previous })
        setUpdated(true)
        setDestination(undefined)
        return
      }
      if (!canCopy || !editor?.markdown)
        throw Error('Open the note in the block editor and try again.')
      // Parse only the reviewed text. Editor JSON can still contain private
      // link targets and attachment filenames that the user never approved.
      const initial = JSON.stringify(editor.markdown.parse(copy.markdown))
      if (destination.id) {
        const page = await add({
          space: destination.id,
          title: copy.title,
          initial,
          cover: copy.cover,
        })
        await visit(destination.id, page)
      } else {
        const id = await create({
          name: destination.name,
          firstTitle: copy.title,
          initial,
          cover: copy.cover,
        })
        await visit(id)
      }
    })
  }
  if (me && destination?.type === 'publish' && destination.previous && original === undefined)
    return <Loader label="Opening the public copy…" />
  if (me && destination)
    return (
      <ReviewCopy
        note={note}
        cover={cover}
        current={current}
        previous={original}
        destination={destination}
        busy={busy}
        error={error}
        back={() => review()}
        submit={send}
      />
    )
  return (
    <>
      <div className="share-tabs" aria-label="Sharing options">
        {(['publish', 'collaborate', 'account'] as const).map((item) =>
          item === 'account' && !me ? null : (
            <button
              key={item}
              aria-pressed={tab === item}
              onClick={() => {
                setTab(item)
                setConfirm(false)
                setError('')
              }}
            >
              {item === 'publish' ? 'Publish' : item === 'collaborate' ? 'Collaborate' : 'Account'}
            </button>
          ),
        )}
      </div>
      <div className="share-contents" key={tab}>
        {tab === 'account' && me ? (
          <Profile me={me} />
        ) : (
          <>
            <div className="share-line share-title">
              <span className="share-book" aria-hidden="true">
                {cover ? (
                  <Artwork id={cover} y={note.coverY} thumb />
                ) : (
                  <Bookplate name={headline} />
                )}
              </span>
              <div>
                <h3>{tab === 'publish' && current ? current.title : headline}</h3>
                <span role="status">
                  {tab === 'collaborate' ? <Users /> : current ? <Globe2 /> : <LockKeyhole />}
                  {tab === 'collaborate'
                    ? 'Personal note'
                    : current
                      ? updated
                        ? 'Published just now'
                        : 'Published · ' +
                          new Date(current.updated).toLocaleDateString(undefined, {
                            month: 'short',
                            day: 'numeric',
                          })
                      : list === undefined && me
                        ? 'Checking access…'
                        : 'Private'}
                </span>
              </div>
            </div>
            {tab === 'collaborate' ? (
              <p>
                Work together in a separate workspace. Members can edit every page there. Your vault
                stays private.
              </p>
            ) : (
              <p>
                {current
                  ? 'Anyone with this link can read the public copy. Choose which changes to publish next.'
                  : 'Publish a read-only copy anyone with the link can open. Future edits stay private until you publish again.'}
              </p>
            )}
            {me === undefined ? (
              <Loader />
            ) : !me ? (
              <Login />
            ) : tab === 'publish' ? (
              list === undefined ? (
                <Loader />
              ) : (
                <>
                  {current && (
                    <div className="share-links">
                      <CopyLink url={url} />
                      <a
                        className="button quiet"
                        target="_blank"
                        rel="noopener noreferrer"
                        href={url}
                      >
                        Read page <ArrowUpRight />
                      </a>
                    </div>
                  )}
                  {!current && (
                    <small className="private-assets">
                      Your files, uploaded covers and linked notes stay in your vault.
                    </small>
                  )}
                  <div className="form-end">
                    {current &&
                      (confirm ? (
                        <>
                          <button className="button quiet" onClick={() => setConfirm(false)}>
                            Cancel
                          </button>
                          <button
                            className="button danger-fill"
                            disabled={busy}
                            onClick={() =>
                              void run(async () => {
                                await revoke({ slug: current.slug })
                                setUpdated(false)
                              })
                            }
                          >
                            Turn off link
                          </button>
                        </>
                      ) : (
                        <button className="button quiet danger" onClick={() => setConfirm(true)}>
                          Unpublish
                        </button>
                      ))}
                    {!confirm && (
                      <button
                        className={'button ' + (current ? '' : 'primary')}
                        disabled={busy}
                        onClick={() =>
                          review({
                            type: 'publish',
                            previous: current
                              ? { slug: current.slug, updated: current.updated }
                              : null,
                          })
                        }
                      >
                        {current ? 'Review update' : 'Review public copy'} <ArrowRight />
                      </button>
                    )}
                  </div>
                </>
              )
            ) : spaces === undefined ? (
              <Loader />
            ) : (
              <>
                {canCopy ? (
                  <>
                    <div className="share-label">Copy this note to</div>
                    {spaces.map((space) => (
                      <button
                        key={space.id}
                        className="share-option"
                        disabled={busy}
                        onClick={() => review({ type: 'team', name: space.name, id: space.id })}
                      >
                        <Users size={16} />
                        <span>{space.name}</span>Review <ArrowUpRight size={15} />
                      </button>
                    ))}
                    <form
                      className="form"
                      onSubmit={(e) => {
                        e.preventDefault()
                        if (name.trim()) review({ type: 'team', name: name.trim() })
                      }}
                    >
                      <label>
                        New workspace
                        <input
                          maxLength={64}
                          placeholder="e.g. Our cookbook"
                          required
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                        />
                      </label>
                      <p>
                        Copies the {cover ? 'cover, ' : ''}blocks and link names once. Files,
                        properties and linked notes stay in your vault.
                      </p>
                      <button className="button primary" disabled={!name.trim() || busy}>
                        <Plus />
                        Review workspace copy
                      </button>
                    </form>
                  </>
                ) : (
                  <p>Live collaboration requires a Markdown note open in the block editor.</p>
                )}
                <button
                  type="button"
                  className="share-option"
                  onClick={() => void run(() => visit())}
                >
                  All shared workspaces <ArrowUpRight size={16} />
                </button>
              </>
            )}
          </>
        )}
        {error && <Feedback>{error}</Feedback>}
      </div>
      {me && tab === 'publish' && (
        <button className="share-manage" onClick={() => void run(() => visit())}>
          Manage published pages <ChevronRight size={13} />
        </button>
      )}
    </>
  )
}
