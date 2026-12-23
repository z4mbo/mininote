// The site build substitutes a versioned list of public files here.
// Requests for API data, invites, published pages, accounts, provider calls,
// custom covers and vault content must never enter this cache.
const release = /* MININOTE_BUILD */ null
const prefix = 'mininote-editor-'
const name = prefix + release.id
// Each required file with the digest it had in this build.
const essential = new Map(Object.entries(release.files))
const extra = new Set([...release.art, ...release.extras])

async function missing() {
  if (!(await caches.has(name))) return [...essential.keys()]
  const kept = new Set()
  for (const { url } of await (await caches.open(name)).keys()) kept.add(new URL(url).pathname)
  return [...essential.keys()].filter((path) => !kept.has(path))
}
let filling
// Installation and repair share this. addAll keeps every file or none of them, and
// the digest refuses a file from another release while a deployment is under way.
function fill() {
  filling ??= (async () => {
    const paths = await missing()
    if (!paths.length) return
    const cache = await caches.open(name)
    try {
      await cache.addAll(
        paths.map(
          (path) =>
            new Request(path, {
              credentials: 'omit',
              cache: 'no-cache',
              redirect: 'error',
              integrity: essential.get(path),
            }),
        ),
      )
    } catch (error) {
      // After a rollback the active worker can own a cache of the same name.
      if (!(await cache.keys()).length) await caches.delete(name)
      throw error
    }
  })().finally(() => {
    filling = undefined
  })
  return filling
}

// The new worker waits for the old tabs to close. Never reload an editor
// or switch its lazy imports to a new version while somebody is typing.
self.addEventListener('install', (event) => event.waitUntil(fill()))
// Settings asks whether every required file is here. The answer is only yes or no,
// and nothing is downloaded unless somebody asks for a repair.
self.addEventListener('message', (event) => {
  const [port] = event.ports
  const repair = event.data === 'mininote:repair'
  if (!port || (!repair && event.data !== 'mininote:check')) return
  event.waitUntil(
    (async () => {
      try {
        if (repair) await fill()
        port.postMessage(!(await missing()).length)
      } catch {
        port.postMessage(false)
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
  // Storage can be unavailable while the network is fine.
  const hit = await caches.match(path, { cacheName: name }).catch(() => undefined)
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
      await (await caches.open(name)).put(path, response.clone())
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
