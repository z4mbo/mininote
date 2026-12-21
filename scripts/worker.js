// The site build substitutes a versioned list of public files here.
// Requests for API data, invites, published pages, accounts, provider calls,
// custom covers and vault content must never enter this cache.
const release = /* MININOTE_BUILD */ null
const prefix = 'mininote-editor-'
const name = prefix + release.id
const essential = new Set(release.files)
const extra = new Set([...release.art, ...release.extras])

self.addEventListener('install', (event) => {
  // The new worker waits for the old tabs to close. Never reload an editor
  // or switch its lazy imports to a new version while somebody is typing.
  event.waitUntil(
    (async () => {
      const cache = await caches.open(name)
      try {
        const files = release.files.map(
          (path) => new Request(path, { credentials: 'omit', cache: 'reload', redirect: 'error' }),
        )
        await cache.addAll(files)
      } catch (error) {
        await caches.delete(name)
        throw error
      }
    })(),
  )
})
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith(prefix) && key !== name) await caches.delete(key)
      await self.clients.claim()
    })(),
  )
})

async function shell(request) {
  try {
    const response = await fetch(request)
    if (response.status < 500) return response
  } catch {
    /* Offline, load the dedicated editor shell below. */
  }
  return (await caches.match('/editor.html', { cacheName: name })) ?? Response.error()
}
async function asset(request, path) {
  const cache = await caches.open(name)
  const hit = await cache.match(path)
  if (hit) return hit
  const response = await fetch(request)
  // Only public artwork and optional PDF code listed by this build.
  if (
    extra.has(path) &&
    response.ok &&
    !response.redirected &&
    response.type === 'basic' &&
    (path.endsWith('.webp')
      ? response.headers.get('content-type')?.startsWith('image/webp')
      : /^(?:text|application)\/javascript\b/i.test(response.headers.get('content-type') ?? ''))
  ) {
    try {
      await cache.put(path, response.clone())
    } catch {
      /* Leave room for notes first. */
    }
  }
  return response
}
self.addEventListener('fetch', (event) => {
  const { request } = event
  if (
    request.method !== 'GET' ||
    request.headers.has('authorization') ||
    request.headers.has('range')
  )
    return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  if (request.mode === 'navigate') {
    if (url.pathname === '/app' || url.pathname === '/app/') event.respondWith(shell(request))
    return
  }
  if (url.search || url.pathname === '/editor.html') return
  if (essential.has(url.pathname) || extra.has(url.pathname))
    event.respondWith(asset(request, url.pathname))
})
