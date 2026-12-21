import { createServer } from 'node:http'
import { randomBytes } from 'node:crypto'
import { resolve, extname, join, dirname } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { diskStore } from './disk-store.mjs'
import { authorize, digest, hashPattern, vaultHandler } from './protocol.mjs'

const home = dirname(fileURLToPath(import.meta.url))
const dist = resolve(home, '../dist')
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.jpg': 'image/jpeg',
}
export function generateKey() {
  return 'mn_' + randomBytes(32).toString('base64url')
}
export async function makeServer({ folder, hash, origins = [], webRoot = dist }) {
  if (!hashPattern.test(hash))
    throw new Error('Provide MININOTE_TOKEN_HASH or a generated sync token.')
  const store = await diskStore(folder)
  const handler = vaultHandler((auth) => (authorize(auth, [hash]) ? store : null), origins)
  const security = JSON.parse(await readFile(join(home, '../vercel.json'), 'utf8')).headers[0]
    .headers
  const http = createServer(async (req, res) => {
    const end = (status) => {
      res.statusCode = status
      res.end()
    }
    try {
      const path = new URL(req.url, 'http://127.0.0.1').pathname
      res.setHeader('X-Content-Type-Options', 'nosniff')
      if (path === '/api/info') {
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify({ version: 1, mode: 'self', billing: 'off' }))
        return
      }
      if (path === '/api/wallpapers') {
        const { default: wallpapers } = await import('../api/wallpapers.mjs')
        await wallpapers(req, res)
        return
      }
      if (path.startsWith('/api/')) return await handler(req, res)
      if (!['GET', 'HEAD'].includes(req.method)) return end(405)
      const privateRoute = path === '/app' || path.startsWith('/app/') || path.startsWith('/s/')
      if (privateRoute || path === '/editor.html')
        res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive')
      const guide = path.match(/^\/uses\/([a-z-]+)\/?$/)
      const relative = privateRoute
        ? 'editor.html'
        : path === '/'
          ? 'index.html'
          : guide
            ? 'uses/' + guide[1] + '.html'
            : path.slice(1)
      if (
        !/^(?:(?:assets|downloads|art|site|uses|templates|social)\/)?[\w-][\w.-]*$/.test(
          relative,
        ) ||
        !mime[extname(relative)]
      )
        return end(404)
      const response = await readFile(join(webRoot, relative))
      for (const { key, value } of security) res.setHeader(key, value)
      res.setHeader('Content-Type', mime[extname(relative)])
      res.setHeader(
        'Cache-Control',
        relative.startsWith('assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
      )
      res.end(response)
    } catch (e) {
      if (!res.headersSent) end(e.code === 'ENOENT' ? 404 : 500)
      else res.end()
    }
  })
  http.requestTimeout = 30000
  http.headersTimeout = 12000
  return http
}

async function start() {
  const env = process.env
  const folder = resolve(env.MININOTE_VAULT_DIR ?? join(home, 'data', 'vault'))
  const keyFile = resolve(env.MININOTE_KEY_FILE ?? join(home, 'data', 'sync.key'))
  if (process.argv.includes('--init')) {
    await mkdir(dirname(keyFile), { recursive: true, mode: 0o700 })
    await writeFile(keyFile, generateKey() + '\n', { mode: 0o600, flag: 'wx' })
    console.log(
      'Created the private sync key at ' + keyFile + '. Keep this file outside the vault.',
    )
    return
  }
  const key =
    env.MININOTE_TOKEN ??
    (env.MININOTE_TOKEN_HASH ? '' : (await readFile(keyFile, 'utf8').catch(() => '')).trim())
  if (!env.MININOTE_TOKEN_HASH && !/^[A-Za-z0-9._~-]{32,160}$/.test(key))
    throw new Error('Run npm run server -- --init first.')
  const port = Number(env.MININOTE_PORT ?? 4317)
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error('Choose a valid local port.')
  const origins = (env.MININOTE_ORIGINS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  const server = await makeServer({
    folder,
    hash: env.MININOTE_TOKEN_HASH ?? digest(key),
    origins: [...origins, 'http://localhost:' + port, 'http://127.0.0.1:' + port],
  })
  server.listen(port, '127.0.0.1', () =>
    console.log('Mininote is listening on http://127.0.0.1:' + port),
  )
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  start().catch((error) => {
    console.error(error.message)
    process.exitCode = 1
  })
}
