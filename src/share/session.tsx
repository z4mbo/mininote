import { Component, useEffect, useState, type ReactNode } from 'react'
import { ConvexReactClient, useConvexAuth, useMutation, useQuery } from 'convex/react'
import { ConvexAuthProvider, useAuthActions } from '@convex-dev/auth/react'
import {
  useSignInWithUsernamePasskey,
  useAddPasskey,
  useRemovePasskey,
} from '@convex-dev/auth/methods/username-passkey/react'
import { ConvexError } from 'convex/values'
import {
  ArrowRight,
  Check,
  Copy,
  Fingerprint,
  KeyRound,
  LoaderCircle,
  LogOut,
  Pencil,
  Plus,
  X,
} from 'lucide-react'
import { api } from '../../convex/_generated/api'
import { Brand, IconButton } from '../ui'
import type { Id } from '../../convex/_generated/dataModel'
import './share.css'

export interface Me {
  id: Id<'users'>
  name: string
}
export const endpoint = import.meta.env.VITE_CONVEX_URL as string | undefined
let client: ConvexReactClient | undefined
function convex() {
  return (client ??= new ConvexReactClient(endpoint!))
}
const authApi = {
  refreshSession: api.auth.refreshSession,
  signOut: api.auth.signOut,
  isAuthenticated: api.auth.isAuthenticated,
}
export function Feedback({ children }: { children: ReactNode }) {
  return (
    <p className="share-error" role="alert">
      {children}
    </p>
  )
}
export function statusMessage(error: unknown) {
  if (error instanceof ConvexError && typeof error.data === 'string') return error.data
  return 'Couldn’t save this change. Check your connection and try again.'
}
export function Loader({ label = 'Opening…' }: { label?: string }) {
  return (
    <div className="share-loading" role="status">
      <LoaderCircle size={16} className="spinning" />
      {label}
    </div>
  )
}
export function Absent({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <main className="sharing-absent">
      <a href="/">
        <Brand />
      </a>
      <h1>{title}</h1>
      {children}
      <a href="/app">
        Back to your notes <ArrowRight size={15} />
      </a>
    </main>
  )
}
export class ShareBoundary extends Component<{ children: ReactNode }, { error: boolean }> {
  state = { error: false }
  static getDerivedStateFromError() {
    return { error: true }
  }
  render() {
    return this.state.error ? (
      <div className="share-recover">
        <Feedback>This page is unavailable or your access has changed.</Feedback>
        <button type="button" className="button" onClick={() => location.reload()}>
          Reload
        </button>{' '}
        <a className="button quiet" href="/app">
          Your notes
        </a>
      </div>
    ) : (
      this.props.children
    )
  }
}
export function Account({ children }: { children: ReactNode }) {
  if (!endpoint)
    return (
      <div className="share-recover">
        <p>Sharing is turned off on this server. Your personal vault works on its own.</p>
        <a className="button quiet" href="/app">
          Back to your notes
        </a>
      </div>
    )
  return (
    <ShareBoundary>
      <ConvexAuthProvider client={convex()} api={authApi}>
        {children}
      </ConvexAuthProvider>
    </ShareBoundary>
  )
}
export function useAccount() {
  const { isLoading, isAuthenticated } = useConvexAuth()
  const me = useQuery(api.users.current, isAuthenticated ? {} : 'skip')
  return isLoading ? undefined : isAuthenticated ? me : null
}

function reason(code: string) {
  switch (code) {
    case 'USERNAME_TOO_SHORT':
      return 'Use a longer username.'
    case 'USERNAME_TOO_LONG':
      return 'Use a shorter username.'
    case 'USERNAME_HAS_INVALID_CHARACTERS':
      return 'Try letters, numbers and underscores.'
    case 'USERNAME_TAKEN':
      return 'That name was just taken. Choose another.'
    case 'CHALLENGE_EXPIRED':
      return 'Sign-in timed out. Please try again.'
    case 'WEBAUTHN_UNSUPPORTED':
      return 'Open Mininote in a browser with passkey support.'
    case 'PASSKEY_ALREADY_REGISTERED':
      return 'This device already has a passkey for Mininote.'
    case 'UNKNOWN_CREDENTIAL':
      return 'This passkey doesn’t match the account.'
    case 'CEREMONY_ABORTED':
      return 'Sign-in was cancelled. Try again or choose a different username.'
    default:
      return 'Couldn’t verify this passkey. Please try again.'
  }
}
export function Login() {
  const { signIn, pending } = useSignInWithUsernamePasskey(api.auth)
  const [username, setName] = useState('')
  const [error, setError] = useState('')
  if (location.hostname === '127.0.0.1' && import.meta.env.DEV)
    return (
      <a className="button" href={location.href.replace('127.0.0.1', 'localhost')}>
        Use localhost for passkeys <ArrowRight />
      </a>
    )
  return (
    <form
      className="form share-login"
      onSubmit={async (e) => {
        e.preventDefault()
        setError('')
        try {
          const result = await signIn({ username: username.trim() })
          if (result.status === 'error') setError(reason(result.userError.error))
        } catch {
          setError('Couldn’t connect. Check your network and try again.')
        }
      }}
    >
      <label>
        Username
        <input
          className="field"
          placeholder="Your name on Mininote"
          autoComplete="username webauthn"
          autoCapitalize="none"
          spellCheck={false}
          required
          disabled={pending}
          value={username}
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      <button className="button primary" disabled={!username.trim() || pending}>
        {pending ? <LoaderCircle className="spinning" /> : <Fingerprint />}
        {pending ? 'Waiting for your device…' : 'Continue with a passkey'}
      </button>
      {error && <Feedback>{error}</Feedback>}
      <p>
        New username? Your device will create a passkey. Use a name you’re happy for collaborators
        to see.
      </p>
    </form>
  )
}

export function Profile({ me }: { me: Me }) {
  const result = useQuery(api.auth.listPasskeys, {})
  const { signOut } = useAuthActions()
  const { addPasskey, pending: adding } = useAddPasskey(api.auth)
  const { removePasskey, pending: removing } = useRemovePasskey(api.auth)
  const rename = useMutation(api.auth.renamePasskey)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState('')
  const [name, setName] = useState('')
  const [remove, setRemove] = useState('')
  const busy = adding || removing
  async function run(action: () => Promise<{ success: boolean; userError?: { error: string } }>) {
    setError('')
    try {
      const answer = await action()
      if (!answer.success) setError(reason(answer.userError?.error ?? ''))
      else {
        setEditing('')
        setRemove('')
      }
    } catch (e) {
      setError(statusMessage(e))
    }
  }
  return (
    <div className="share-profile">
      <div className="share-line">
        <strong>@{me.name}</strong>
        <button className="button quiet" onClick={() => void signOut()}>
          <LogOut /> Sign out
        </button>
      </div>
      <p>
        Save a second passkey before switching devices. You’ll need an existing passkey to add or
        remove one.
      </p>
      {result?.success &&
        result.passkeys.map(({ name: label, passkeyId: id, createdAt }) => (
          <div key={id} className="share-line">
            <KeyRound size={16} />
            {editing === id ? (
              <form
                className="share-inline"
                onSubmit={(e) => {
                  e.preventDefault()
                  void run(() => rename({ passkeyId: id, name: name.trim() }))
                }}
              >
                <input
                  className="field"
                  aria-label="Passkey name"
                  autoFocus
                  maxLength={60}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
                <button className="icon-button" disabled={!name.trim()} aria-label="Save name">
                  <Check size={16} />
                </button>
                <IconButton icon={X} label="Cancel" onClick={() => setEditing('')} />
              </form>
            ) : (
              <>
                <span>
                  {label || 'Passkey'}
                  <small>Added {new Date(createdAt).toLocaleDateString()}</small>
                </span>
                {remove === id ? (
                  <>
                    <button
                      className="button quiet danger"
                      disabled={busy}
                      onClick={() => void run(() => removePasskey(id))}
                    >
                      Remove
                    </button>
                    <IconButton icon={X} label="Cancel" onClick={() => setRemove('')} />
                  </>
                ) : (
                  <>
                    <IconButton
                      icon={Pencil}
                      label="Rename passkey"
                      onClick={() => {
                        setName(label ?? '')
                        setEditing(id)
                      }}
                    />
                    {result.passkeys.length > 1 && (
                      <IconButton
                        icon={X}
                        label="Remove passkey"
                        disabled={busy}
                        onClick={() => setRemove(id)}
                      />
                    )}
                  </>
                )}
              </>
            )}
          </div>
        ))}
      {error && <Feedback>{error}</Feedback>}
      <button className="button" disabled={busy} onClick={() => void run(() => addPasskey())}>
        <Plus />
        Add a passkey
      </button>
    </div>
  )
}
export function CopyLink({ url, label = 'Copy link' }: { url: string; label?: string }) {
  const [state, setState] = useState<'ready' | 'copied' | 'select'>('ready')
  useEffect(() => {
    setState('ready')
  }, [url])
  useEffect(() => {
    if (state !== 'copied') return
    const timer = setTimeout(() => setState('ready'), 1800)
    return () => clearTimeout(timer)
  }, [state])
  return state === 'select' ? (
    <input
      className="field"
      aria-label={label}
      autoFocus
      onFocus={(e) => e.target.select()}
      readOnly
      value={url}
    />
  ) : (
    <button
      className="button primary"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(url)
          setState('copied')
        } catch {
          setState('select')
        }
      }}
    >
      {state === 'copied' ? (
        <>
          <Check />
          Copied
        </>
      ) : (
        <>
          <Copy />
          {label}
        </>
      )}
    </button>
  )
}

export function usePageTheme() {
  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme: dark)')
    function apply() {
      let theme = 'system'
      try {
        theme = JSON.parse(localStorage.getItem('mini:preferences') ?? '{}').theme || 'system'
      } catch {
        /* default */
      }
      document.documentElement.dataset.theme =
        theme === 'system' ? (media.matches ? 'dark' : 'light') : theme
    }
    apply()
    media.addEventListener('change', apply)
    return () => media.removeEventListener('change', apply)
  }, [])
}
