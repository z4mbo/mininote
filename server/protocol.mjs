import { createHash, timingSafeEqual } from 'node:crypto'

export const maxBytes = 2 * 1024 * 1024
export const maxList = 4 * 1024 * 1024
export const digest = (bytes) => createHash('sha256').update(bytes).digest('hex')
export const hashPattern = /^[0-9a-f]{64}$/
export const keyFor = (s) => s.normalize('NFC').toLowerCase()
export const fail = (status) => Object.assign(new Error('Vault request failed.'), { status })
export function validPath(path, folder = false) {
  if (typeof path !== 'string' || path.length > 720 || (!folder && !/^.+\.(md|tex)$/i.test(path)))
    return false
  const parts = path.split('/')
  return (
    parts.length <= 24 &&
    parts.every(
      (n) =>
        n &&
        n.length <= 160 &&
        Buffer.byteLength(n) <= 255 &&
        n.trim() === n &&
        !n.startsWith('.') &&
        !n.endsWith('.') &&
        !/[<>:"/\\|?*\x00-\x1f]/.test(n) &&
        !/^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i.test(n) &&
        n.toLowerCase() !== 'node_modules',
    )
  )
}
export function normalize(data) {
  if (!data || data.schema !== 1 || !Array.isArray(data.files) || data.files.length > 4000)
    throw fail(400)
  const taken = new Set()
  let bytes = 0,
    reviewCount = 0
  const files = data.files.map((f) => {
    if (
      !f ||
      !validPath(f.path) ||
      typeof f.hash !== 'string' ||
      !hashPattern.test(f.hash) ||
      !Number.isSafeInteger(f.size) ||
      f.size < 0 ||
      f.size > maxBytes ||
      !Number.isSafeInteger(f.modified) ||
      f.modified < 0 ||
      f.modified > 8640000000000000 ||
      taken.has(keyFor(f.path))
    )
      throw fail(400)
    taken.add(keyFor(f.path))
    bytes += f.size
    if (bytes > 64 * 1024 * 1024) throw fail(413)
    const file = { path: f.path, hash: f.hash, size: f.size, modified: f.modified }
    if (f.reviews !== undefined) {
      if (!f.reviews || typeof f.reviews !== 'object' || Array.isArray(f.reviews)) throw fail(400)
      for (const [id, p] of Object.entries(f.reviews)) {
        if (
          !hashPattern.test(id) ||
          !p ||
          ![p.due, p.interval, p.reps, p.last].every(
            (n) => Number.isSafeInteger(n) && n >= 0 && n <= 8640000000000000,
          ) ||
          p.interval > 365
        )
          throw fail(400)
        if (++reviewCount > 20000) throw fail(413)
        const { due, interval, reps, last } = p
        ;(file.reviews ??= {})[id] = { due, interval, reps, last }
      }
    }
    if (f.images !== undefined) {
      if (
        !Array.isArray(f.images) ||
        f.images.length > 256 ||
        f.images.some((id) => typeof id !== 'string' || !hashPattern.test(id))
      )
        throw fail(400)
      if (f.images.length) file.images = [...new Set(f.images)].sort()
    }
    if (f.favorite === true) file.favorite = true
    if (
      typeof f.cover === 'string' &&
      (/^[a-z][a-z-]{1,39}$/.test(f.cover) || /^pic-[a-f0-9]{64}$/.test(f.cover))
    ) {
      file.cover = f.cover
      if (Number.isInteger(f.coverY) && f.coverY >= 0 && f.coverY <= 100) file.coverY = f.coverY
    }
    return file
  })
  for (const file of files) {
    const parts = keyFor(file.path).split('/')
    while (parts.length > 1) {
      parts.pop()
      if (taken.has(parts.join('/'))) throw fail(400)
    }
  }
  files.sort((a, b) => (a.path === b.path ? 0 : a.path < b.path ? -1 : 1))
  const result = { schema: 1, files }
  function folder(path) {
    if (!validPath(path, true)) throw fail(400)
    const parts = keyFor(path).split('/')
    while (parts.length) {
      if (taken.has(parts.join('/'))) throw fail(400)
      parts.pop()
    }
    return path
  }
  if (data.folders !== undefined) {
    if (!Array.isArray(data.folders) || data.folders.length > 4000) throw fail(400)
    if (data.folders.length) result.folders = [...new Set(data.folders.map(folder))].sort()
  }
  if (data.defaultFolder !== undefined && data.defaultFolder !== '')
    result.defaultFolder = folder(data.defaultFolder)
  if (data.daily !== undefined) {
    const prefs = data.daily
    if (
      !prefs ||
      typeof prefs.folder !== 'string' ||
      /^templates(?:\/|$)/i.test(prefs.folder) ||
      typeof prefs.template !== 'string' ||
      typeof prefs.cover !== 'boolean'
    )
      throw fail(400)
    if (
      prefs.template &&
      !/^[a-z-]{1,48}$/.test(prefs.template) &&
      !(/^templates\/.+\.md$/i.test(prefs.template) && validPath(prefs.template))
    )
      throw fail(400)
    result.daily = {
      folder: prefs.folder ? folder(prefs.folder) : '',
      template: prefs.template,
      cover: prefs.cover,
    }
  }
  if (Buffer.byteLength(JSON.stringify(result)) > maxList - 32) throw fail(413)
  return result
}
export function authorize(value, hashes) {
  if (!/^Bearer [A-Za-z0-9._~-]{32,160}$/.test(value ?? '')) return
  const actual = digest(value.slice(7))
  const allowed = hashes.some(
    (h) => hashPattern.test(h) && timingSafeEqual(Buffer.from(h), Buffer.from(actual)),
  )
  return allowed ? actual : undefined
}
export function headers(req, res, allow = []) {
  const origin = req.headers.origin
  res.setHeader('Cache-Control', 'private, no-store, max-age=0')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Vary', 'Origin')
  if (origin) {
    const ok = [
      'https://mininote.imbored.fun',
      'tauri://localhost',
      'https://tauri.localhost',
      'http://tauri.localhost',
      ...allow,
    ].includes(origin)
    if (!ok) throw fail(403)
    res.setHeader('Access-Control-Allow-Origin', origin)
    res.setHeader('Access-Control-Expose-Headers', 'ETag')
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Authorization,Content-Type,If-Match,If-None-Match',
    )
    res.setHeader('Access-Control-Allow-Methods', 'GET,PUT,OPTIONS')
    res.setHeader('Access-Control-Max-Age', '600')
    if (req.headers['access-control-request-private-network'] === 'true')
      res.setHeader('Access-Control-Allow-Private-Network', 'true')
  }
}
async function body(req, limit, json = false) {
  if (Number(req.headers['content-length'] ?? 0) > limit) throw fail(413)
  const content = req.headers['content-type']?.split(';')[0]
  if (content !== (json ? 'application/json' : 'application/octet-stream')) throw fail(415)
  if (json && req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body))
    return req.body
  let data
  if (Buffer.isBuffer(req.body)) data = req.body
  else if (typeof req.body === 'string') data = Buffer.from(req.body)
  else {
    const chunks = []
    let size = 0
    for await (const part of req) {
      size += part.length
      if (size > limit) throw fail(413)
      chunks.push(part)
    }
    data = Buffer.concat(chunks)
  }
  if (data.length > limit) throw fail(413)
  if (!json) return data
  try {
    return JSON.parse(data.toString('utf8'))
  } catch {
    throw fail(400)
  }
}
export function textBytes(bytes) {
  if (bytes.length > maxBytes || bytes.includes(0)) throw fail(400)
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    throw fail(400)
  }
  return bytes
}

export function webp(bytes) {
  return (
    bytes.length >= 20 &&
    bytes.length <= maxBytes &&
    bytes.toString('latin1', 0, 4) === 'RIFF' &&
    bytes.readUInt32LE(4) === bytes.length - 8 &&
    bytes.toString('latin1', 8, 12) === 'WEBP' &&
    ['VP8 ', 'VP8L', 'VP8X'].includes(bytes.toString('latin1', 12, 16))
  )
}

// Covers and document content have separate validation rules. A digest
// uploaded for one purpose cannot be smuggled into a file of another type.
export function references(data) {
  const refs = new Map()
  for (const file of data.files) {
    const previous = refs.get(file.hash)
    if (previous && (previous.image || previous.size !== file.size)) throw fail(400)
    refs.set(file.hash, { image: false, size: file.size })
    const pictures = [...(file.images ?? [])]
    if (file.cover?.startsWith('pic-')) pictures.push(file.cover.slice(4))
    for (const hash of pictures) {
      if (!hashPattern.test(hash) || refs.get(hash)?.image === false) throw fail(400)
      refs.set(hash, { image: true })
    }
  }
  if ([...refs.values()].filter((ref) => ref.image).length > 256) throw fail(413)
  return refs
}
export function checkObject(bytes, hash, ref) {
  if (!bytes || digest(bytes) !== hash) throw fail(409)
  if (ref.image) {
    if (!webp(bytes)) throw fail(400)
  } else {
    if (ref.size !== bytes.length) throw fail(400)
    textBytes(bytes)
  }
  return bytes
}

const buckets = new Map()
function tooMany(ip) {
  const t = Date.now()
  if (buckets.size > 1500) for (const [id, b] of buckets) if (b.expires < t) buckets.delete(id)
  const bucket = buckets.get(ip)
  if (bucket && bucket.expires > t) return ++bucket.count > 80
  if (buckets.size > 3000) return true
  buckets.set(ip, { count: 1, expires: t + 60000 })
  return false
}
export function vaultHandler(resolve, origins = []) {
  return async function (req, res) {
    try {
      headers(req, res, origins)
      if (req.method === 'OPTIONS') {
        res.statusCode = 204
        res.end()
        return
      }
      const { pathname, searchParams } = new URL(req.url, 'http://127.0.0.1')
      if (pathname !== '/api/vault' && pathname !== '/api/content') throw fail(404)
      const store = resolve(req.headers.authorization)
      if (!store) {
        const remote = String(req.headers['x-vercel-forwarded-for'] ?? req.socket.remoteAddress)
        throw fail(tooMany(remote) ? 429 : 401)
      }
      if (!['GET', 'PUT'].includes(req.method)) throw fail(405)
      if (pathname === '/api/vault') {
        res.setHeader('Content-Type', 'application/json; charset=utf-8')
        if (req.method === 'GET') {
          const { etag, data } = await store.read(req.headers['if-none-match'])
          res.setHeader('ETag', etag)
          if (!data || etag === req.headers['if-none-match']) {
            res.statusCode = 304
            res.end()
            return
          }
          res.end(JSON.stringify(data))
          return
        }
        const expected = req.headers['if-match']
        if (!expected || expected === '*') throw fail(428)
        const input = await body(req, maxList, true)
        let next = normalize(input)
        // The first desktop preview understands Markdown and covers only.
        // Preserve fields that those clients cannot send back during an edit.
        if (input.portable !== true || input.hasDaily !== true) {
          const current = await store.read()
          if (current.etag !== expected) throw fail(412)
          const prior = new Map(current.data.files.map((f) => [keyFor(f.path), f]))
          next = normalize({
            ...next,
            daily: next.daily ?? current.data.daily,
            folders: input.portable ? next.folders : (next.folders ?? current.data.folders),
            defaultFolder: input.portable
              ? next.defaultFolder
              : (next.defaultFolder ?? current.data.defaultFolder),
            files: input.portable
              ? next.files
              : next.files.map((f) => {
                  const old = prior.get(keyFor(f.path))
                  return {
                    ...f,
                    reviews: f.reviews ?? old?.reviews,
                    images: f.images ?? old?.images,
                  }
                }),
          })
        }
        const etag = await store.commit(expected, next)
        res.setHeader('ETag', etag)
        res.statusCode = 204
        res.end()
        return
      }
      const hash = searchParams.get('hash')
      if (!hashPattern.test(hash ?? '')) throw fail(400)
      if (req.method === 'GET') {
        const bytes = await store.get(hash)
        if (!bytes) throw fail(404)
        res.setHeader('Content-Type', 'application/octet-stream')
        res.setHeader('Content-Disposition', 'attachment')
        res.end(bytes)
        return
      }
      const bytes = await body(req, maxBytes)
      if (!webp(bytes)) textBytes(bytes)
      if (digest(bytes) !== hash) throw fail(400)
      await store.put(hash, bytes)
      res.statusCode = 204
      res.end()
    } catch (e) {
      res.statusCode =
        typeof e.status === 'number' && e.status >= 400 && e.status <= 599 ? e.status : 500
      res.end()
    }
  }
}
