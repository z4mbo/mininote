import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

type Answer = boolean | undefined
// A worker that answers like the real one. undefined is a worker from before the protocol.
class Worker extends EventTarget {
  asked: string[] = []
  ready: Answer
  repair: () => Answer | Promise<Answer>
  constructor(ready: Answer, repair: () => Answer | Promise<Answer> = () => false) {
    super()
    this.ready = ready
    this.repair = repair
  }
  async postMessage(question: string, [port]: MessagePort[]) {
    this.asked.push(question)
    if (question === 'mininote:repair') this.ready = await this.repair()
    if (this.ready !== undefined) port.postMessage(this.ready)
  }
}
class Registration extends EventTarget {
  installing: Worker | null = null
  waiting: Worker | null = null
  active: Worker | null = null
  update = vi.fn(async () => {})
}
let registration: Registration
let register: ReturnType<typeof vi.fn>
let offline: typeof import('../src/workspace/Offline')
const text = () => renderToString(createElement(offline.Offline))
const says = (words: RegExp) => vi.waitFor(() => expect(text()).toMatch(words))

beforeEach(async () => {
  registration = new Registration()
  register = vi.fn(async () => registration)
  vi.stubEnv('PROD', true)
  vi.stubGlobal('window', { isSecureContext: true, caches: {} })
  vi.stubGlobal('navigator', { serviceWorker: { register } })
  vi.resetModules()
  offline = await import('../src/workspace/Offline')
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('offline status', () => {
  it('follows the first installation without announcing an update', async () => {
    const worker = new Worker(true)
    registration.installing = worker
    await offline.prepareOffline()
    expect(text()).toContain('Preparing')
    registration.installing = null
    registration.waiting = worker
    worker.dispatchEvent(new Event('statechange'))
    await offline.checkOffline()
    expect(text()).toContain('Preparing')
    registration.waiting = null
    registration.active = worker
    worker.dispatchEvent(new Event('statechange'))
    await says(/Ready to use offline/)
  })
  it('withdraws Ready after an eviction and only asks', async () => {
    const worker = (registration.active = new Worker(true))
    await offline.prepareOffline()
    expect(text()).toContain('Ready to use offline')
    worker.ready = false
    await offline.checkOffline()
    expect(text()).toContain('unavailable')
    expect(new Set(worker.asked)).toEqual(new Set(['mininote:check']))
    expect(register).toHaveBeenCalledTimes(1)
    expect(registration.update).not.toHaveBeenCalled()
  })
  it('repairs the same worker once per attempt and offers Retry again after a failure', async () => {
    let finish = (_: boolean) => {}
    const worker = new Worker(false, () => new Promise<boolean>((resolve) => (finish = resolve)))
    registration.active = worker
    await offline.prepareOffline()
    expect(text()).toContain('Retry')
    const repairs = () => worker.asked.filter((s) => s === 'mininote:repair').length

    const failed = offline.prepareOffline(true)
    void offline.prepareOffline(true)
    await vi.waitFor(() => expect(repairs()).toBe(1))
    // Opening Settings again meanwhile must not offer a button that does nothing.
    await offline.checkOffline()
    expect(text()).toContain('Preparing')
    expect(text()).not.toContain('Retry')
    finish(false)
    await failed
    expect(repairs()).toBe(1)
    expect(text()).toContain('Retry')
    expect(registration.update).toHaveBeenCalledTimes(1)

    const repaired = offline.prepareOffline(true)
    await vi.waitFor(() => expect(repairs()).toBe(2))
    finish(true)
    await repaired
    expect(text()).toContain('Ready to use offline')
    expect(registration.update).toHaveBeenCalledTimes(1)
  })
  it('asks for the next release when an old worker stays silent', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const worker = (registration.active = new Worker(undefined))
    const first = offline.prepareOffline()
    await vi.advanceTimersByTimeAsync(5000)
    await first
    expect(text()).toContain('unavailable')
    registration.update.mockImplementation(async () => {
      registration.installing = new Worker(true)
      registration.dispatchEvent(new Event('updatefound'))
    })
    const retry = offline.prepareOffline(true)
    await vi.advanceTimersByTimeAsync(10000)
    await retry
    expect(worker.asked).not.toContain('mininote:repair')
    expect(text()).toContain('Preparing')
    const next = registration.installing!
    registration.installing = null
    registration.waiting = next
    next.dispatchEvent(new Event('statechange'))
    vi.useRealTimers()
    await says(/Update ready/)
  })
  it('announces an update only when the waiting worker is complete, and repairs that one', async () => {
    const active = (registration.active = new Worker(true))
    const waiting = (registration.waiting = new Worker(false, () => true))
    await offline.prepareOffline()
    expect(text()).toContain('Retry')
    await offline.prepareOffline(true)
    expect(text()).toContain('Update ready')
    expect(waiting.asked).toContain('mininote:repair')
    expect(active.asked).toEqual([])
  })
  it('stays usable when registration or an update is refused', async () => {
    register.mockRejectedValueOnce(new Error('Denied'))
    await offline.prepareOffline()
    expect(text()).toContain('Retry')
    registration.active = new Worker(false)
    registration.update.mockRejectedValueOnce(new Error('No connection'))
    await offline.prepareOffline(true)
    expect(text()).toContain('Retry')
    registration.active = new Worker(true)
    await offline.prepareOffline(true)
    expect(text()).toContain('Ready to use offline')
  })
})
