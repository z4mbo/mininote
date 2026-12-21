import { exportReviews, importReviews, sameReviews } from '../study/reviews'
import type { RecordBook } from '../study/decks'
import { managedHashes } from '../core/assets'
import { checkWebp } from '../core/bytes'
import type { Notebook } from '../core/store'
import { checksum, localCover, saveCover } from '../core/covers'
import { storage } from '../core/db'
import type { Note, Vault } from '../core/model'
import { MAX_NOTE_BYTES, assertText } from '../core/paths'
import { equivalent, merge, validate, type FileInfo, type Manifest } from './merge'

export const managed = 'https://mininote.imbored.fun'
export interface Connection {
  origin: string
  key: string
}
export interface Accepted {
  etag: string
  data: Manifest
  when: number
}
export class Retry extends Error {}
const encoder = new TextEncoder()
const cache = new WeakMap<Note, Promise<FileInfo>>()
export function connection(address: string, key: string): Connection {
  let u: URL
  try {
    u = new URL(address.trim())
  } catch {
    throw new Error('Enter the complete HTTPS address of your server.')
  }
  const isLoopback = ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname)
  if (
    (u.protocol !== 'https:' && !(u.protocol === 'http:' && isLoopback)) ||
    u.username ||
    u.password ||
    u.search ||
    u.hash ||
    u.pathname !== '/'
  )
    throw new Error('Enter only the server origin. HTTPS is required outside localhost.')
  if (!/^[A-Za-z0-9._~-]{32,160}$/.test(key.trim()))
    throw new Error('Paste the complete sync key for this vault.')
  return { origin: u.origin, key: key.trim() }
}
export async function many<T>(items: Iterable<T>, fn: (value: T) => Promise<void>) {
  const list = Array.from(items)
  let index = 0
  await Promise.all(
    Array.from({ length: Math.min(5, list.length) }, async () => {
      while (index < list.length) await fn(list[index++])
    }),
  )
}
async function limited(response: Response, limit: number) {
  if (Number(response.headers.get('Content-Length') ?? 0) > limit)
    throw new Error('This file is too large to sync.')
  const reader = response.body?.getReader()
  if (!reader) return new ArrayBuffer(0)
  const buffers: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    total += value.byteLength
    if (total > limit) {
      await reader.cancel()
      throw new Error('The server response exceeded the vault limit.')
    }
    buffers.push(value)
  }
  const bytes = new Uint8Array(total)
  let offset = 0
  for (const part of buffers) {
    bytes.set(part, offset)
    offset += part.length
  }
  return bytes.buffer
}
const errors: Record<number, string> = {
  400: 'One of your files, paths or cover images is unsupported.',
  401: 'This sync key was declined. Check the vault and key.',
  403: 'This server does not allow connections from this app.',
  404: 'The server could not find this vault or a requested file.',
  409: 'A server file is missing, unsafe or changed outside Mininote. Check the server folder.',
  413: 'This vault exceeds the file or storage limit.',
  429: 'Too many requests. Sync will retry later.',
}
export function transport(config: Connection, signal: AbortSignal) {
  const { origin, key } = connection(config.origin, config.key)
  async function send(path: string, headers: Record<string, string>, body?: ArrayBuffer | string) {
    signal.throwIfAborted()
    const c = new AbortController()
    const abort = () => c.abort()
    const timeout = setTimeout(abort, 45000)
    signal.addEventListener('abort', abort, { once: true })
    try {
      const response = await fetch(origin + '/api/' + path, {
        method: body === undefined ? 'GET' : 'PUT',
        headers: { ...headers, Authorization: 'Bearer ' + key },
        body,
        redirect: 'error',
        referrerPolicy: 'no-referrer',
        credentials: 'omit',
        cache: 'no-store',
        signal: c.signal,
      })
      if (response.status === 412) throw new Retry()
      if (!response.ok && response.status !== 304)
        throw new Error(
          errors[response.status] ?? 'Sync is unavailable. Changes are saved here and will retry.',
        )
      const data = await limited(response, path === 'vault' ? 4194304 : MAX_NOTE_BYTES)
      return { data, etag: response.headers.get('ETag'), status: response.status }
    } catch (error) {
      if (error instanceof TypeError || c.signal.aborted)
        throw new Error('Can’t reach the server. Check your connection or Tailscale.')
      throw error
    } finally {
      clearTimeout(timeout)
      signal.removeEventListener('abort', abort)
    }
  }
  function tag(value: string | null) {
    if (!value || value.length > 240 || /[\r\n]/.test(value))
      throw new Error('This address did not return a Mininote vault.')
    return value
  }
  return {
    async read(previous?: Accepted) {
      const res = await send('vault', previous ? { 'If-None-Match': previous.etag } : {})
      if (res.status === 304 && previous) return previous
      const etag = tag(res.etag)
      let json
      try {
        json = JSON.parse(new TextDecoder().decode(res.data))
      } catch {
        throw new Error('This address did not return a Mininote vault.')
      }
      return { etag, data: validate(json), when: Date.now() }
    },
    async get(hash: string) {
      const { data } = await send('content?hash=' + hash, {})
      if ((await checksum(data)) !== hash)
        throw new Error(
          'A downloaded file failed its integrity check. Your local copy has been kept.',
        )
      return data
    },
    async put(hash: string, bytes: ArrayBuffer) {
      if ((await checksum(bytes)) !== hash)
        throw new Error('A file changed before upload. Try syncing again.')
      await send('content?hash=' + hash, { 'Content-Type': 'application/octet-stream' }, bytes)
    },
    async commit(etag: string, data: Manifest) {
      const response = await send(
        'vault',
        { 'Content-Type': 'application/json', 'If-Match': etag },
        JSON.stringify({ ...data, portable: true, hasDaily: true }),
      )
      return tag(response.etag)
    },
  }
}
function info(n: Note) {
  const found = cache.get(n)
  if (found) return found
  const job = (async () => {
    assertText(n.text)
    const bytes = encoder.encode(n.text)
    return {
      path: n.path,
      modified: n.modified,
      size: bytes.length,
      hash: await checksum(bytes.buffer),
      favorite: n.favorite,
      reviews: await exportReviews(n),
      images: /\.tex$/i.test(n.path) ? [] : managedHashes(n.text),
      cover: n.cover,
      coverY: n.coverY,
    }
  })()
  cache.set(n, job)
  return job
}
const empty: Manifest = { schema: 1, files: [] }
export async function exchange(
  config: Connection,
  notes: Note[],
  last: Accepted | undefined,
  signal: AbortSignal,
  unchanged: () => boolean,
  media: ReturnType<Notebook['syncImages']>,
  vault: Pick<Vault, 'defaultFolder' | 'folders' | 'daily'>,
) {
  const server = transport(config, signal)
  const remote = await server.read(last)
  const texts = new Map<string, string>()
  const files: FileInfo[] = []
  const remoteImages = new Set(remote.data.files.flatMap((f) => f.images ?? []))
  await many(
    notes.filter((n) => !n.trashed),
    async (n) => {
      const f = await info(n)
      // A pasted reference to a file outside this vault must never cause a
      // read from another vault or an unrelated file on disk.
      files.push({
        ...f,
        images: f.images?.filter((hash) => media.known.has(hash) || remoteImages.has(hash)),
      })
      texts.set(f.hash, n.text)
    },
  )
  const local = validate({
    schema: 1,
    files,
    folders: vault.folders,
    defaultFolder: vault.defaultFolder,
    daily: vault.daily,
  })
  const { data, conflicts } = merge(last?.data ?? empty, local, remote.data)
  const known = new Set<string>()
  for (const f of remote.data.files) {
    known.add(f.hash)
    for (const id of f.images ?? []) known.add(id)
    if (f.cover && localCover(f.cover)) known.add(f.cover.slice(4))
  }
  const covers = new Set<string>(),
    sizes = new Map<string, number>()
  for (const f of data.files) {
    if (f.cover && localCover(f.cover)) covers.add(f.cover)
    sizes.set(f.hash, f.size)
  }
  const changed = !equivalent(remote.data, data)
  const toUpload = new Map<string, ArrayBuffer>()
  await many(covers, async (id) => {
    const hash = id.slice(4)
    if (known.has(hash) && last?.data === remote.data && !changed) return
    const saved = await storage.image(id)
    if (!saved) {
      if (!known.has(hash))
        throw new Error('A custom cover is missing. Choose it again to resume sync.')
      const bytes = await server.get(hash)
      checkWebp(bytes)
      await saveCover(new Blob([bytes], { type: 'image/webp' }))
    } else if (!known.has(hash)) toUpload.set(hash, await saved.arrayBuffer())
  })
  await many(sizes, async ([hash, size]) => {
    if (!texts.has(hash)) {
      const bytes = await server.get(hash)
      if (bytes.byteLength !== size) throw new Error('A downloaded file has the wrong size.')
      const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
      assertText(text)
      texts.set(hash, text)
    } else if (!known.has(hash)) toUpload.set(hash, encoder.encode(texts.get(hash)!).buffer)
  })
  const embedded = new Set<string>()
  for (const f of data.files) {
    if (!f.images?.length) continue
    const referenced = new Set(managedHashes(texts.get(f.hash)!))
    for (const id of f.images) if (referenced.has(id)) embedded.add(id)
  }
  await many(embedded, async (id) => {
    if (!unchanged()) throw new Retry()
    if (!known.has(id)) {
      const bytes = await media.read(id)
      if (!bytes) throw Error('One of the images in this vault is missing.')
      checkWebp(bytes)
      toUpload.set(id, bytes)
    } else if (!media.known.has(id)) {
      const bytes = await server.get(id)
      if (!unchanged()) throw new Retry()
      await media.save(id, bytes)
    }
  })
  signal.throwIfAborted()
  if (!unchanged()) throw new Retry()
  await many(toUpload, ([hash, bytes]) => server.put(hash, bytes))
  if (!unchanged()) throw new Retry()
  const update = !equivalent(data, local)
  const reviews = new Map<string, RecordBook>()
  if (update) {
    const byPath = new Map(notes.filter((n) => !n.trashed).map((n) => [n.path, n]))
    const localFiles = new Map(local.files.map((f) => [f.path, f]))
    for (const f of data.files) {
      if (!f.reviews) continue
      const prior = localFiles.get(f.path)
      const current =
        prior?.hash === f.hash && sameReviews(prior.reviews, f.reviews)
          ? byPath.get(f.path)?.reviews
          : await importReviews(texts.get(f.hash)!, f.reviews)
      if (current) reviews.set(f.path, current)
    }
  }
  if (!unchanged()) throw new Retry()
  const etag = changed ? await server.commit(remote.etag, data) : remote.etag
  signal.throwIfAborted()
  if (!unchanged()) throw new Retry()
  return {
    accepted: { etag, data, when: Date.now() },
    texts,
    conflicts,
    update,
    reviews,
  }
}
