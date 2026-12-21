import { useSyncExternalStore } from 'react'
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
let installing = false
export async function prepareOffline() {
  if (!offlineCapable || installing) return
  installing = true
  emit('preparing')
  try {
    const registration = await navigator.serviceWorker.register('/vault-worker.js', {
      scope: '/app',
      updateViaCache: 'none',
    })
    const check = async () => {
      if (registration.waiting) {
        emit('waiting')
        return
      }
      if (registration.active) {
        const names = (await caches.keys()).filter((s) => s.startsWith('mininote-editor-'))
        const ready = await Promise.all(
          names.map((cacheName) => caches.match('/editor.html', { cacheName })),
        )
        if (ready.some(Boolean)) {
          emit('ready')
          return
        }
      }
      if (!registration.installing) emit('unavailable')
    }
    const listen = () =>
      registration.installing?.addEventListener(
        'statechange',
        () => void check().catch(() => emit('unavailable')),
      )
    registration.addEventListener('updatefound', listen)
    listen()
    await check()
    void navigator.serviceWorker.ready.then(check).catch(() => emit('unavailable'))
  } catch {
    emit('unavailable')
  } finally {
    installing = false
  }
}
export function Offline() {
  const phase = useSyncExternalStore(subscribe, state)
  if (!offlineCapable) return null
  return (
    <div className="offline-info" role="status">
      {phase === 'ready' ? (
        <>
          <Check size={14} />
          Personal editor ready offline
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
          Offline start is unavailable. <button onClick={() => void prepareOffline()}>Retry</button>
        </>
      )}
    </div>
  )
}
