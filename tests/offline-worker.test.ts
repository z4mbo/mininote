import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
// @ts-expect-error A build script without types.
import { buildWorker } from '../scripts/offline.mjs'

const origin = 'https://mininote.test'
type Asked = {
  url: string
  cache: string
  credentials: string
  redirect: string
  integrity: string
}
type Release = { script: string; files: Map<string, string>; name: string }

async function build(version: string): Promise<Release> {
  const dist = await mkdtemp(path.join(tmpdir(), 'mininote-offline-'))
  try {
    for (const dir of ['assets', 'art', 'site']) await mkdir(path.join(dist, dir))
    const names = [
      ...['editor.html', 'manifest.webmanifest', 'mark.svg', 'grain.svg', 'hero.webp'],
      ...['kyoto.webp', 'site/spring-wide.webp', 'dusk.webp', 'icon-192.png', 'icon-512.png'],
      ...['art/lake-small.webp', 'art/lake.webp', 'assets/pdf-1.js', 'assets/private.map'],
    ]
    for (const name of names) await writeFile(path.join(dist, name), name)
    // The same address holds another page in each release.
    await writeFile(path.join(dist, 'editor.html'), 'editor ' + version)
    await writeFile(path.join(dist, 'assets/App-' + version + '.js'), 'app ' + version)
    await buildWorker(dist)
    const script = await readFile(path.join(dist, 'vault-worker.js'), 'utf8')
    const { id, files } = JSON.parse(script.match(/const release = (\{.*\})/)![1])
    const required = new Map<string, string>()
    for (const name of Object.keys(files))
      required.set(name, await readFile(path.join(dist, name), 'utf8'))
    return { script, files: required, name: 'mininote-editor-' + id }
  } finally {
    await rm(dist, { recursive: true, force: true })
  }
}

let old: Release
let latest: Release
beforeAll(async () => {
  vi.spyOn(console, 'log').mockImplementation(() => {})
  old = await build('old')
  latest = await build('new')
})

let stores: Map<string, Map<string, string>>
let server: Map<string, string>
let refused: Set<string>
let asked: Asked[]
let broken: boolean
beforeEach(() => {
  stores = new Map()
  server = new Map(old.files)
  refused = new Set()
  asked = []
  broken = false
})

// The parts of the Cache API that the worker uses. addAll keeps everything or nothing.
const caches = {
  has: async (name: string) => stores.has(name),
  keys: async () => [...stores.keys()],
  delete: async (name: string) => stores.delete(name),
  match: async (file: string, { cacheName }: { cacheName: string }) => {
    if (broken) throw new DOMException('Denied', 'SecurityError')
    const hit = stores.get(cacheName)?.get(file)
    return hit === undefined ? undefined : new Response(hit)
  },
  open: async (name: string) => {
    if (broken) throw new DOMException('Denied', 'SecurityError')
    if (!stores.has(name)) stores.set(name, new Map())
    const store = stores.get(name)!
    return {
      keys: async () => [...store.keys()].map((file) => ({ url: origin + file })),
      addAll: async (requests: Asked[]) => {
        const bodies = await Promise.all(
          requests.map(async (request) => {
            asked.push(request)
            await new Promise((resolve) => setTimeout(resolve))
            const file = new URL(request.url).pathname
            const text = server.get(file)
            if (text === undefined || refused.has(file)) throw new TypeError('Bad status')
            const digest = 'sha256-' + createHash('sha256').update(text).digest('base64')
            if (request.integrity !== digest) throw new TypeError('Bad digest')
            return [file, text] as const
          }),
        )
        for (const [file, text] of bodies) store.set(file, text)
      },
    }
  },
}
class FakeRequest {
  constructor(file: string, init: object) {
    Object.assign(this, init, { url: origin + file })
  }
}

function run(release: Release) {
  const handlers = new Map<string, (event: object) => void>()
  // skipWaiting is missing on purpose. Calling it fails the test.
  const self = {
    addEventListener: (type: string, f: (event: object) => void) => handlers.set(type, f),
    clients: { claim: async () => {} },
    location: { origin },
  }
  const network = async (request: Request) =>
    new Response('online ' + new URL(request.url).pathname)
  new Function('self', 'caches', 'Request', 'fetch', release.script)(
    self,
    caches,
    FakeRequest,
    network,
  )
  const emit = async (type: string, event: object = {}) => {
    let work: Promise<unknown> | undefined
    handlers.get(type)!({ ...event, waitUntil: (p: Promise<unknown>) => (work = p) })
    await work
  }
  const ask = async (data: unknown) => {
    const replies: unknown[] = []
    await emit('message', { data, ports: [{ postMessage: (v: unknown) => replies.push(v) }] })
    return replies
  }
  const load = async (file: string) => {
    let response: Promise<Response> | undefined
    const request = { url: origin + file, method: 'GET', mode: 'cors', headers: new Headers() }
    handlers.get('fetch')!({ request, respondWith: (p: Promise<Response>) => (response = p) })
    return (await response)?.text()
  }
  return {
    emit,
    load,
    install: () => emit('install'),
    check: () => ask('mininote:check'),
    repair: () => ask('mininote:repair'),
    ask,
  }
}
const kept = (release: Release) => stores.get(release.name)
const files = () => asked.map((request) => new URL(request.url).pathname)

describe('offline worker', () => {
  it('installs exactly the public list, revalidated, without credentials and pinned to the build', async () => {
    await run(old).install()
    expect(kept(old)).toEqual(old.files)
    expect([...old.files.keys()]).toContain('/assets/App-old.js')
    for (const file of ['/art/lake.webp', '/assets/pdf-1.js', '/assets/private.map'])
      expect(old.files.has(file)).toBe(false)
    for (const request of asked) {
      expect(request).toMatchObject({ cache: 'no-cache', credentials: 'omit', redirect: 'error' })
      expect(request.integrity).toMatch(/^sha256-/)
    }
  })
  it('leaves no cache behind when an installation fails', async () => {
    refused.add('/mark.svg')
    await expect(run(old).install()).rejects.toThrow()
    expect(stores.size).toBe(0)
  })
  it('notices any missing file or a missing cache, says only yes or no and never downloads', async () => {
    const worker = run(old)
    await worker.install()
    asked = []
    expect(await worker.check()).toEqual([true])
    for (const file of old.files.keys()) {
      kept(old)!.delete(file)
      expect(await worker.check()).toEqual([false])
      kept(old)!.set(file, old.files.get(file)!)
    }
    stores.clear()
    expect(await worker.check()).toEqual([false])
    expect(stores.size).toBe(0)
    expect(asked).toEqual([])
  })
  it('repairs only what is missing, once for everybody who asks', async () => {
    const worker = run(old)
    await worker.install()
    asked = []
    kept(old)!.delete('/assets/App-old.js')
    expect(await Promise.all([worker.repair(), worker.repair()])).toEqual([[true], [true]])
    expect(files()).toEqual(['/assets/App-old.js'])
    expect(kept(old)).toEqual(old.files)
    stores.clear()
    expect(await worker.repair()).toEqual([true])
    expect(kept(old)).toEqual(old.files)
  })
  it('keeps nothing from a failed repair and can try again', async () => {
    const worker = run(old)
    await worker.install()
    kept(old)!.delete('/assets/App-old.js')
    kept(old)!.delete('/mark.svg')
    refused.add('/assets/App-old.js')
    expect(await worker.repair()).toEqual([false])
    expect(kept(old)!.size).toBe(old.files.size - 2)
    refused.clear()
    expect(await worker.repair()).toEqual([true])
    expect(kept(old)).toEqual(old.files)
  })
  it('refuses files of another release during a deployment', async () => {
    const worker = run(old)
    await worker.install()
    kept(old)!.delete('/editor.html')
    server = new Map(latest.files)
    expect(await worker.repair()).toEqual([false])
    expect(kept(old)!.has('/editor.html')).toBe(false)
    // An installation that meets the previous server fails as a whole.
    server = new Map([...latest.files, ['/editor.html', old.files.get('/editor.html')!]])
    await expect(run(latest).install()).rejects.toThrow()
    expect([...stores.keys()]).toEqual([old.name])
  })
  it('protects the active cache when a rollback installs the same release again', async () => {
    await run(old).install()
    asked = []
    await run(old).install()
    expect(asked).toEqual([])
    kept(old)!.delete('/mark.svg')
    refused.add('/mark.svg')
    await expect(run(old).install()).rejects.toThrow()
    expect(kept(old)!.size).toBe(old.files.size - 1)
  })
  it('keeps the previous release until the next one is activated', async () => {
    await run(old).install()
    server = new Map(latest.files)
    const next = run(latest)
    await next.install()
    expect(await run(old).check()).toEqual([true])
    stores.set('unrelated', new Map())
    await next.emit('activate')
    expect([...stores.keys()]).toEqual([latest.name, 'unrelated'])
  })
  it('answers no and still loads the app when storage is unavailable', async () => {
    const worker = run(old)
    await worker.install()
    expect(await worker.load('/assets/App-old.js')).toBe('app old')
    broken = true
    expect(await worker.check()).toEqual([false])
    expect(await worker.repair()).toEqual([false])
    expect(await worker.load('/assets/App-old.js')).toBe('online /assets/App-old.js')
  })
  it('ignores other messages', async () => {
    const worker = run(old)
    for (const data of [null, 'repair', { type: 'mininote:repair' }])
      expect(await worker.ask(data)).toEqual([])
    await worker.emit('message', { data: 'mininote:repair', ports: [] })
    expect(asked).toEqual([])
  })
})
