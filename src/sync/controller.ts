import { sameDaily } from '../core/days'
import { useEffect, useMemo, useSyncExternalStore } from 'react'
import { storage } from '../core/db'
import type { Vault } from '../core/model'
import { message, type Notebook } from '../core/store'
import { exchange, Retry, type Accepted } from './client'

interface State {
  phase: 'idle' | 'pending' | 'working' | 'offline' | 'error' | 'complete'
  error?: string
  when?: number
}
type Remote = NonNullable<Vault['connection']>
const name = (id: string) => 'base:' + id
class SyncSession {
  private view: State = { phase: 'idle' }
  private listeners = new Set<() => void>()
  private timer?: ReturnType<typeof setTimeout>
  private running = false
  private job?: Promise<void>
  private pending = false
  private abort = new AbortController()
  private key?: string
  private book: Notebook
  private remote?: Remote
  constructor(book: Notebook) {
    this.book = book
    this.remote = book.state().vault.connection
  }
  subscribe = (cb: () => void) => {
    this.listeners.add(cb)
    return () => {
      this.listeners.delete(cb)
    }
  }
  status = () => this.view
  private active = () =>
    !this.abort.signal.aborted && this.remote?.id === this.book.state().vault.connection?.id
  private update(patch: State) {
    if (!this.active()) return
    this.view = { when: this.view.when, ...patch }
    for (const cb of this.listeners) cb()
  }
  private queue = (delay = 1400) => {
    if (!this.active()) return
    if (this.running) {
      this.pending = true
      return
    }
    clearTimeout(this.timer)
    if (this.view.phase === 'complete') this.update({ phase: 'pending' })
    this.timer = setTimeout(this.run, delay)
  }
  private async transfer(remote: Remote) {
    const book = this.book
    if (!this.active()) return
    await book.catchUp()
    if (!this.active()) return
    await book.flush()
    if (!book.availableForSync())
      throw new Error('Resolve the local save or folder access issue to resume sync.')
    if (!this.key) this.key = await storage.get<string>('key:' + remote.id)
    if (!this.key)
      throw new Error('This device is missing its key. Disconnect and reconnect this vault.')
    const last = await storage.get<Accepted>(name(remote.id))
    const { notes, vault } = book.state()
    const stable = () => {
      const now = book.state()
      return (
        this.active() &&
        now.notes === notes &&
        sameDaily(now.vault.daily, vault.daily) &&
        now.vault.defaultFolder === vault.defaultFolder &&
        now.vault.folders === vault.folders &&
        book.availableForSync()
      )
    }
    const result = await exchange(
      { origin: remote.origin, key: this.key },
      notes,
      last,
      this.abort.signal,
      stable,
      book.syncImages(),
      vault,
    )
    if (!stable()) throw new Retry()
    book.applySync(result)
    this.pending = false
    const saved = book.state().notes
    await book.flush()
    if (!this.active()) return
    if (!book.availableForSync()) throw new Error('Finish saving locally before syncing again.')
    if (saved !== book.state().notes) this.pending = true
    if (last?.etag !== result.accepted.etag) await storage.set(name(remote.id), result.accepted)
    this.update({ phase: 'complete', when: Date.now() })
  }
  run = () =>
    (this.job ??= this.runOnce().finally(() => {
      this.job = undefined
    }))
  // Give an edit made just before closing a chance to reach the next device.
  // Local writes are awaited separately, even if the network is unavailable.
  finish = async () => {
    if (!this.remote || !this.active() || !navigator.onLine || this.view.phase === 'offline') return
    const settled = () => this.view.phase === 'complete' && !this.pending && !this.job
    if (settled()) return
    let expired = false
    let handle: ReturnType<typeof setTimeout> | undefined
    const deadline = new Promise<void>((resolve) => {
      handle = setTimeout(() => {
        expired = true
        resolve()
      }, 4000)
    })
    const drain = async () => {
      for (let i = 0; i < 3 && !expired && this.active() && !settled(); i++) {
        await this.run()
        if (this.view.phase === 'error' || this.view.phase === 'offline') break
      }
    }
    try {
      await Promise.race([drain(), deadline])
    } finally {
      clearTimeout(handle)
    }
  }
  private runOnce = async () => {
    const remote = this.remote
    if (this.running || !remote || !this.active()) return
    clearTimeout(this.timer)
    if (!navigator.onLine) {
      this.update({ phase: 'offline' })
      return
    }
    this.running = true
    this.pending = false
    this.update({ phase: 'working' })
    try {
      if (navigator.locks)
        await navigator.locks.request(
          'mininote:sync:' + remote.id,
          { signal: this.abort.signal },
          () => this.transfer(remote),
        )
      else await this.transfer(remote)
    } catch (error) {
      if (error instanceof Retry) {
        this.pending = true
        this.update({ phase: 'pending' })
      } else this.update({ phase: 'error', error: message(error) })
    } finally {
      this.running = false
      if (this.pending && this.active()) this.queue()
    }
  }
  disconnect = async () => {
    this.abort.abort()
    clearTimeout(this.timer)
    if (this.book.state().vault.connection?.id === this.remote?.id) await this.book.configureSync()
  }
  start = () => {
    if (!this.remote || this.book.demo) return
    this.abort = new AbortController()
    let last = this.book.state()
    const off = this.book.subscribe(() => {
      const now = this.book.state()
      if (
        now.notes === last.notes &&
        sameDaily(now.vault.daily, last.vault.daily) &&
        now.vault.defaultFolder === last.vault.defaultFolder &&
        now.vault.folders === last.vault.folders
      )
        return
      last = now
      this.queue()
    })
    const wake = () => {
      if (!document.hidden) this.queue(350)
      else if (this.view.phase === 'pending') void this.run()
    }
    const offline = () => this.update({ phase: 'offline' })
    window.addEventListener('focus', wake)
    window.addEventListener('online', wake)
    window.addEventListener('offline', offline)
    document.addEventListener('visibilitychange', wake)
    const poll = setInterval(() => {
      if (document.hidden || this.running) return
      if (this.book.state().vault.kind !== 'browser')
        void this.book.refresh().then(() => this.run())
      else void this.run()
    }, 30000)
    void this.run()
    return () => {
      this.abort.abort()
      off()
      clearInterval(poll)
      clearTimeout(this.timer)
      window.removeEventListener('focus', wake)
      window.removeEventListener('online', wake)
      window.removeEventListener('offline', offline)
      document.removeEventListener('visibilitychange', wake)
    }
  }
}

export function useSync(book: Notebook, vault: Vault) {
  const session = useMemo(() => new SyncSession(book), [book, vault.id, vault.connection?.id])
  const state = useSyncExternalStore(session.subscribe, session.status)
  useEffect(session.start, [session])
  const mode = vault.connection?.mode
  const label = !mode
    ? 'Set up sync'
    : state.phase === 'error'
      ? 'Sync needs attention'
      : state.phase === 'offline'
        ? 'Offline · Saved locally'
        : state.phase === 'pending'
          ? 'Waiting to sync'
          : state.phase === 'complete'
            ? mode === 'cloud'
              ? 'Cloud · Synced'
              : 'Server · Synced'
            : 'Syncing…'
  return { state, run: session.run, finish: session.finish, disconnect: session.disconnect, label }
}
