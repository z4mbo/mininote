import sharp from 'sharp'

const uid = /^[a-z0-9]{6}$/
const origins = ['https://tauri.localhost', 'http://tauri.localhost', 'tauri://localhost']
const allowed = (w) =>
  w?.category === 'general' &&
  w?.purity === 'sfw' &&
  uid.test(w.id) &&
  Number(w.ratio) > 1.1 &&
  w.file_size > 0 &&
  w.file_size < 16 * 1024 * 1024
const cache = new Map()
async function query(path) {
  const found = cache.get(path)
  if (found && found.until > Date.now()) return found.value
  const result = await fetch('https://wallhaven.cc/api/v1/' + path, {
    signal: AbortSignal.timeout(8500),
    redirect: 'error',
    headers: { 'User-Agent': 'Mininote/1.0 (+https://github.com/z4mbo/mininote)' },
  })
  if (!result.ok) throw Object.assign(new Error(), { status: result.status === 429 ? 429 : 502 })
  const payload = await result.json()
  if (cache.size >= 80) cache.delete(cache.keys().next().value)
  cache.set(path, { value: payload, until: Date.now() + 300000 })
  return payload
}
export default async function wallpapers(req, res) {
  const origin = req.headers.origin
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Vary', 'Origin')
  if (origins.includes(origin)) res.setHeader('Access-Control-Allow-Origin', origin)
  function fail(status) {
    res.statusCode = status
    res.end()
  }
  if (req.method !== 'GET') return fail(405)
  const params = new URL(req.url, 'http://127.0.0.1').searchParams
  try {
    if (params.has('id')) {
      const id = params.get('id')
      if (!uid.test(id)) return fail(400)
      const { data: w } = await query('w/' + id)
      if (!allowed(w) || w.id !== id) return fail(404)
      // Only fetch the API-confirmed, safe-for-work file from the fixed image host.
      const suffix =
        w.file_type === 'image/jpeg' ? '.jpg' : w.file_type === 'image/png' ? '.png' : ''
      const url = 'https://w.wallhaven.cc/full/' + id.slice(0, 2) + '/wallhaven-' + id + suffix
      if (!suffix || w.path !== url) return fail(404)
      const response = await fetch(url, { signal: AbortSignal.timeout(11500), redirect: 'error' })
      if (!response.ok || !response.body) return fail(502)
      const chunks = []
      let size = 0
      for await (const part of response.body) {
        size += part.length
        if (size > 16 * 1024 * 1024) return fail(413)
        chunks.push(part)
      }
      const bytes = await sharp(Buffer.concat(chunks), { limitInputPixels: 44800000 })
        .rotate()
        .resize({ width: 2000, height: 1500, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 82 })
        .toBuffer()
      if (bytes.length > 2097152) return fail(413)
      res.setHeader('Cache-Control', 'private, max-age=3600')
      res.setHeader('Content-Type', 'image/webp')
      res.end(bytes)
      return
    }
    const q = (params.get('q') ?? 'landscape').trim()
    const page = Number(params.get('page') ?? 1)
    if (!/^[\p{L}\d _-]{1,60}$/u.test(q) || !Number.isInteger(page) || page < 1 || page > 100)
      return fail(400)
    const result = await query(
      'search?' +
        new URLSearchParams({
          q,
          categories: '100',
          purity: '100',
          sorting: 'toplist',
          order: 'desc',
          page: String(page),
        }),
    )
    res.setHeader('Content-Type', 'application/json')
    res.setHeader('Cache-Control', 'private, max-age=300')
    res.end(
      JSON.stringify({
        more: result.meta.last_page > page,
        items: result.data.filter(allowed).map((w) => ({ id: w.id, resolution: w.resolution })),
      }),
    )
  } catch (e) {
    fail(e.status === 429 ? 429 : 502)
  }
}
