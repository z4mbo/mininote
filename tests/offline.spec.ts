import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { unzipSync, strFromU8 } from 'fflate'
import { body, newNote, saved, start, title } from './helpers'

test.use({ serviceWorkers: 'allow' })

async function inspectCache(page: Page) {
  const { keys, files } = await page.evaluate(async () => {
    const keys = await caches.keys()
    const files = []
    for (const key of keys) {
      const cache = await caches.open(key)
      for (const request of await cache.keys()) {
        const url = new URL(request.url)
        files.push(
          url.origin === location.origin &&
            request.method === 'GET' &&
            !request.headers.has('authorization')
            ? url.pathname + url.search
            : 'unexpected request',
        )
      }
    }
    return { keys, files }
  })
  expect(keys).toHaveLength(1)
  expect(keys[0]).toMatch(/^mininote-editor-[a-f0-9]{20}$/)
  expect(files).toEqual(
    expect.arrayContaining([
      '/editor.html',
      '/kyoto.webp',
      '/site/spring-wide.webp',
      '/manifest.webmanifest',
    ]),
  )
  const allowed =
    /^\/(?:editor\.html|manifest\.webmanifest|(?:mark|grain)\.svg|(?:kyoto|hero|dusk|site\/spring-wide)\.webp|icon-(?:192|512)\.png|art\/[a-z\d-]+\.webp|assets\/[\w.-]+\.(?:m?js|css|woff2))$/
  expect(files.filter((s) => !allowed.test(s))).toEqual([])
  return { version: keys[0], assets: files.length }
}

test('reopen offline, write a new revision and recover its exact Markdown without network access', async ({
  page,
  context,
}) => {
  test.setTimeout(80000)
  const errors: string[] = []
  page.on('pageerror', (err) => errors.push(err.message))
  const live = process.env.MININOTE_TEST_OFFLINE_LIVE === '1'
  await start(page, live ? 'https://mininote.imbored.fun/app' : '/app')
  await page.waitForFunction(
    () => navigator.serviceWorker?.controller?.state === 'activated',
    undefined,
    { timeout: 42000 },
  )
  const first = await inspectCache(page)
  const name = 'At the river'
  await newNote(page, name)
  await body(page).fill('Take the last train.')
  await saved(page)
  await context.setOffline(true)
  await page.reload({ waitUntil: 'domcontentloaded' })
  await expect(title(page)).toHaveValue(name)
  await expect(body(page)).toContainText('Take the last train.')
  const replacement = '夜の川 • Last train at 21:30. Bring the small camera.'
  await body(page).fill(replacement)
  await saved(page)
  await page.reload({ waitUntil: 'domcontentloaded' })
  await expect(body(page)).toContainText(replacement)
  await page.keyboard.press('Control+p')
  const query = page.getByLabel('Search commands')
  await query.fill('backup')
  await query.press('Enter')
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: /Export vault as ZIP/ }).click()
  const file = await download
  const files = unzipSync(await readFile(await file.path()))
  expect(strFromU8(files[name + '.md'])).toBe(replacement)
  const after = await inspectCache(page)
  expect(after.version).toBe(first.version)
  expect(errors).toEqual([])
  if (live) console.log('Verified offline', after)
})
