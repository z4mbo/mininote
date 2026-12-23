import { useEffect, useSyncExternalStore } from 'react'
import { desktop } from '../core/disk'
import { Check, CloudOff, LoaderCircle, RefreshCw } from 'lucide-react'
const offlineCapable =
  import.meta.env.PROD &&
  !desktop &&
  window.isSecureContext &&
  'serviceWorker' in navigator &&
  'caches' in window
type Status = 'preparing' | 'ready' | 'unavailable' | 'waiting'
const listeners = new Set<() => void>()
let status: Status = 'preparing'
function state() {
  return status
}
function emit(value: Status) {
  status = value
  for (const f of listeners) f()
}
function subscribe(f: () => void) {
  listeners.add(f)
  return () => {
    listeners.delete(f)
  }
}
let registration: ServiceWorkerRegistration | undefined
let busy = false
let turn = 0

// The worker answers for its own release. Workers from before this question stay silent.
function ask(worker: ServiceWorker, question: 'check' | 'repair', patience: number) {
  return new Promise<boolean | undefined>((resolve) => {
    const { port1, port2 } = new MessageChannel()
    const finish = (answer?: boolean) => {
      clearTimeout(timer)
      port1.close()
      resolve(answer)
    }
    const timer = setTimeout(finish, patience)
    port1.onmessage = ({ data }) => finish(data === true)
    worker.postMessage('mininote:' + question, [port2])
  })
}
const check = (worker: ServiceWorker) => ask(worker, 'check', 5000)
// The one that opens the editor once every tab is closed. During the very first
// installation there is no active worker, and nothing to ask yet.
const next = () => registration?.active && (registration.waiting ?? registration.active)

export async function checkOffline() {
  if (busy) return
  const mine = ++turn
  let found: Status = 'unavailable'
  try {
    const worker = next()
    if (worker && (await check(worker)))
      found = worker === registration?.waiting ? 'waiting' : 'ready'
    else if (registration?.installing || (registration?.waiting && !registration.active))
      found = 'preparing'
  } catch {
    /* A worker that cannot be asked is not ready. */
  }
  if (mine === turn) emit(found)
}
const recheck = () => void checkOffline()
// Adding the same listener twice has no effect.
function watch() {
  const worker = registration?.installing ?? registration?.waiting
  worker?.addEventListener('statechange', recheck)
}
export async function prepareOffline(retry = false) {
  if (!offlineCapable || busy) return
  busy = true
  turn++
  emit('preparing')
  try {
    registration = await navigator.serviceWorker.register('/vault-worker.js', {
      scope: '/app',
      updateViaCache: 'none',
    })
    registration.addEventListener('updatefound', watch)
    watch()
    const worker = next()
    if (retry && worker) {
      const ready = await check(worker)
      // Browsers stop a worker's task after five minutes.
      const repaired = ready || (ready === false && (await ask(worker, 'repair', 300000)))
      // A silent worker, or one whose files have left the server, needs the next release.
      if (!repaired) await registration.update()
    }
  } catch {
    /* The check below tells what is left. */
  } finally {
    busy = false
  }
  await checkOffline()
}
export function Offline() {
  const phase = useSyncExternalStore(subscribe, state, state)
  // The browser can drop files at any time. Look again whenever Settings opens.
  useEffect(() => {
    if (registration) recheck()
  }, [])
  if (!offlineCapable) return null
  return (
    <div className="offline-info" role="status" tabIndex={-1}>
      {phase === 'ready' ? (
        <>
          <Check size={14} />
          Ready to use offline
        </>
      ) : phase === 'preparing' ? (
        <>
          <LoaderCircle className="spinning" size={14} />
          Preparing offline access…
        </>
      ) : phase === 'waiting' ? (
        <>
          <RefreshCw size={14} />
          Update ready. Reopen after closing all Mininote tabs.
        </>
      ) : (
        <>
          <CloudOff size={14} />
          Offline start is unavailable.{' '}
          <button
            onClick={(e) => {
              // The button leaves while it works. Keep the focus inside Settings.
              e.currentTarget.closest<HTMLElement>('.offline-info')?.focus()
              void prepareOffline(true)
            }}
          >
            Retry
          </button>
        </>
      )}
    </div>
  )
}
