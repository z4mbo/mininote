import { ArrowRight, Check, LoaderCircle } from 'lucide-react'
import { useState } from 'react'
import { Dialog, external } from './ui'
import { desktop } from './core/disk'
const live = 'https://mininote.imbored.fun'

export function Waitlist({
  close,
  interest = 'sync',
}: {
  close: () => void
  interest?: 'sync' | 'ai'
}) {
  const [email, setEmail] = useState('')
  const [status, setStatus] = useState<'ready' | 'busy' | 'success'>('ready')
  const [error, setError] = useState('')
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const website = new FormData(e.currentTarget).get('website')
    setStatus('busy')
    setError('')
    try {
      const response = await fetch('/api/waitlist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, website, interest, consent: true }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok || data.ok !== true)
        throw new Error(data.error || 'Use the public Mininote site to join the early access list.')
      setStatus('success')
    } catch (e) {
      setStatus('ready')
      setError(e instanceof Error ? e.message : 'Could not join the list.')
    }
  }
  return (
    <Dialog
      title={status === 'success' ? 'You’re on the list' : 'Join early access'}
      close={close}
      className="waitlist"
    >
      {status === 'success' ? (
        <div className="form">
          <p>
            We’ll let you know when Mininote Cloud is ready to try. You can keep writing locally in
            the meantime.
          </p>
          <div className="form-end">
            <button className="button primary" onClick={close}>
              <Check />
              Done
            </button>
          </div>
        </div>
      ) : (
        <form className="form" onSubmit={submit}>
          <p>
            Get an invitation to Mininote Cloud, with managed sync and optional AI access. There’s
            no payment today.
          </p>
          {desktop ? (
            <button
              type="button"
              className="button primary"
              onClick={() => external(live + '/?waitlist=' + interest)}
            >
              Join on the website <ArrowRight />
            </button>
          ) : (
            <>
              <label>
                Email address
                <input
                  data-focus
                  required
                  type="email"
                  placeholder="you@example.com"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  maxLength={254}
                />
              </label>
              <input
                type="text"
                name="website"
                tabIndex={-1}
                autoComplete="off"
                hidden
                aria-hidden="true"
              />
              <p>
                By joining, you agree to receive an early-access email. We’ll store your address for
                this invitation.
              </p>
              {error && (
                <p role="alert" className="danger">
                  {error}
                </p>
              )}
              <button className="button primary" disabled={status === 'busy'}>
                {status === 'busy' ? (
                  <LoaderCircle className="spinning" />
                ) : (
                  <>
                    Join the list <ArrowRight />
                  </>
                )}
              </button>
            </>
          )}
        </form>
      )}
    </Dialog>
  )
}
