// - Settings looks for every required file each time it opens, and never fetches one by itself.
// - Retry is withdrawn or disabled while an attempt runs. One that is offered has to work.
// - A repair stays in the page and the worker that asked for it, and refuses a failed response.
import { test, expect, type Page } from '@playwright/test'
import { body, newNote, saved, source, start, title, write } from './helpers'

test.skip(({ browserName }) => browserName !== 'chromium', 'Clears the HTTP cache through CDP')
test.use({
  serviceWorkers: 'allow',
  // Nothing but this computer can be reached, from a page or a worker.
  launchOptions: { args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] },
})

// The same public files as in offline.spec.ts.
const allowed =
  /^\/(?:editor\.html|manifest\.webmanifest|(?:mark|grain)\.svg|(?:kyoto|hero|dusk|site\/spring-wide)\.webp|icon-(?:192|512)\.png|art\/[a-z\d-]+\.webp|assets\/[\w.-]+\.(?:m?js|css|woff2))$/
// Full-size paintings may come and go as they are looked at.
const painting = /^\/art\/(?!.*-small\.webp$)/

async function inspect(page: Page) {
  const { keys, files } = await page.evaluate(async () => {
    const keys = await caches.keys()
    const files: string[] = []
    for (const key of keys)
      for (const { url, method, headers } of await (await caches.open(key)).keys()) {
        const { origin, pathname, search } = new URL(url)
        const plain =
          origin === location.origin && method === 'GET' && !headers.has('authorization')
        files.push(plain ? pathname + search : 'unexpected request')
      }
    return { keys, files }
  })
  expect(files.filter((path) => !allowed.test(path))).toEqual([])
  return { keys, files }
}

async function settings(page: Page) {
  await page.keyboard.press('Control+,')
  const dialog = page.getByRole('dialog', { name: 'Settings', exact: true })
  await expect(dialog).toBeVisible()
  return {
    status: dialog.getByRole('status'),
    retry: dialog.getByRole('button', { name: /retry/i }),
  }
}

for (const lost of ['every file', 'one App chunk'] as const)
  test(`Retry restores the offline editor after the browser drops ${lost}`, async ({
    page,
    context,
  }) => {
    test.setTimeout(90000)
    const errors: string[] = []
    context.on('weberror', (item) => errors.push(item.error().message))

    await start(page)
    const name = 'Night ferry'
    const text = '# 夜の船\n\n- Last boat at **21:30**\n- Bring the small camera • [[At the river]]'
    await newNote(page, name)
    await write(page, text)
    await saved(page)
    // Asking in Settings starts the first, ordinary installation.
    await expect((await settings(page)).status).toContainText(/ready to use offline/i, {
      timeout: 42000,
    })
    await page.waitForFunction(
      () => navigator.serviceWorker.controller?.state === 'activated',
      undefined,
      { timeout: 15000 },
    )

    const { keys, files } = await inspect(page)
    expect(keys).toHaveLength(1)
    const required = files.filter((path) => !painting.test(path))
    const chunks = files.filter((path) => /^\/assets\/App-[\w-]+\.js$/.test(path))
    expect(chunks).toHaveLength(1)
    const [chunk] = chunks
    const gone = lost === 'every file' ? required : [chunk]
    const left = async () => (await inspect(page)).files.filter((path) => gone.includes(path))

    expect(
      await page.evaluate(
        async ([key, path]) =>
          path ? (await caches.open(key)).delete(path) : await caches.delete(key),
        [keys[0], lost === 'every file' ? '' : chunk],
      ),
    ).toBe(true)

    // First in the tab that already said it was ready.
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect((await settings(page)).status).toContainText(/unavailable/i)
    expect(await left()).toEqual([])

    // Then in a page that was loaded again with a connection.
    await page.reload()
    await expect(title(page)).toHaveValue(name)
    await expect(body(page)).toBeVisible()
    let asked = 0
    const refuse = (url: URL) => url.pathname === chunk
    await context.route(refuse, async (route) => {
      asked++
      await route.fulfill({ status: 503, contentType: 'text/javascript', body: '' })
    })
    const { status, retry } = await settings(page)
    await expect(status).toContainText(/unavailable/i)
    expect(await left()).toEqual([])
    expect(asked).toBe(0)

    // This handle is lost with a reload, and differs for another worker.
    const worker = await page.evaluateHandle(() => navigator.serviceWorker.controller)
    const unchanged = () =>
      page.evaluate((before) => !!before && navigator.serviceWorker.controller === before, worker)

    // One file that fails is enough to stay unavailable, and Retry is offered again.
    await retry.click()
    await expect.poll(() => asked).toBeGreaterThan(0)
    await expect(status).toContainText(/unavailable/i, { timeout: 30000 })
    expect((await inspect(page)).files).not.toContain(chunk)
    expect(await unchanged()).toBe(true)

    await context.unroute(refuse)
    const fetched = new Set<string>()
    context.on('request', (request) => {
      const { pathname } = new URL(request.url())
      if (request.serviceWorker() && !painting.test(pathname)) fetched.add(pathname)
    })
    await retry.click()
    await expect(status).toContainText(/ready to use offline/i, { timeout: 30000 })
    expect(await unchanged()).toBe(true)
    expect([...fetched].sort()).toEqual([...gone].sort())
    const repaired = await inspect(page)
    expect(repaired.keys).toEqual(keys)
    expect(repaired.files).toEqual(expect.arrayContaining(required))

    // Only the repaired copy can open the editor now.
    await context.setOffline(true)
    const cdp = await context.newCDPSession(page)
    await cdp.send('Network.clearBrowserCache')
    await page.close()
    const reopened = await context.newPage()
    await reopened.goto('/app', { waitUntil: 'domcontentloaded' })
    await expect(title(reopened)).toHaveValue(name)
    await expect(body(reopened)).toContainText('Last boat at 21:30')
    expect(
      await reopened.evaluate(() =>
        fetch('/api/info').then(
          () => 'online',
          () => 'offline',
        ),
      ),
    ).toBe('offline')
    await reopened.keyboard.press('Control+Shift+e')
    await expect(source(reopened)).toHaveValue(text)
    expect((await inspect(reopened)).keys).toEqual(keys)
    expect(errors).toEqual([])
  })
