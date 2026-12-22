import { test, expect } from '@playwright/test'
import { body, button, find, newNote, saved, source, start, title, write } from './helpers'

test('two tabs see additions and separate unsaved edits even when messages are unavailable', async ({
  context,
  page,
}) => {
  await context.addInitScript(() => {
    Object.defineProperty(window, 'BroadcastChannel', { value: undefined })
  })
  await start(page)
  const other = await context.newPage()
  await start(other)
  await write(page, 'First window wrote about the moon.')
  await saved(page)
  await write(other, 'Another window wrote about the sun.')
  await saved(other)
  await Promise.all([page.reload(), other.reload()])
  await expect(body(page)).toBeVisible()
  const results = await find(page, 'Kyoto in spring')
  await expect(results.filter({ hasText: 'local copy' })).toHaveCount(1)
  await page.keyboard.press('Escape')
  const moon = await find(page, '"wrote about the moon"')
  await expect(moon).toHaveCount(1)
  await moon.first().click()
  await expect(body(page)).toContainText('moon')
  const sun = await find(page, '"wrote about the sun"')
  await expect(sun).toHaveCount(1)
  await sun.first().click()
  await expect(body(page)).toContainText('sun')
})

test('normal tab notifications refresh edited content without stealing selection', async ({
  context,
  page,
}) => {
  await start(page)
  const second = await context.newPage()
  await start(second)
  await write(page, 'A haiku from two windows.')
  await expect(body(second)).toContainText('haiku')
  await newNote(second, 'A bird')
  await write(second, 'At the river')
  await saved(second)
  await expect(title(page)).toHaveValue('Kyoto in spring')
  const first = await find(page, '"At the river"')
  await expect(first).toHaveCount(1)
  await first.click()
  await expect(title(page)).toHaveValue('A bird')
  await expect(body(page)).toContainText('At the river')
})

test.describe('offline browser editor', () => {
  test.use({ serviceWorkers: 'allow' })
  test('reopens offline, loads graph and study, and keeps API responses out of the web cache', async ({
    page,
    context,
  }) => {
    await start(page)
    await page.waitForFunction(
      () => navigator.serviceWorker.controller?.state === 'activated',
      null,
      { timeout: 15000 },
    )
    await newNote(page, 'Offline field guide')
    await write(page, 'A green heron by the lake. [[Ideas]] #wildlife')
    await saved(page)
    const paths = await page.evaluate(async () => {
      await fetch('/api/info')
      await fetch('/app/join?test=nevercache')
      const names = await caches.keys()
      const reqs = await Promise.all(names.map(async (n) => (await caches.open(n)).keys()))
      return reqs.flat().map((r) => new URL(r.url).pathname)
    })
    expect(paths).toContain('/editor.html')
    expect(paths.some((path) => /^\/(?:api|s|app)\//.test(path))).toBe(false)
    expect(
      paths.every((path) =>
        /^\/(?:assets\/|art\/|site\/|[\w.-]+\.(?:png|svg|webp|webmanifest|html)$)/.test(path),
      ),
    ).toBe(true)
    await context.setOffline(true)
    await page.reload()
    await expect(title(page)).toHaveValue('Offline field guide')
    await expect(body(page)).toContainText('A green heron')
    await page.keyboard.press('Control+g')
    await expect(page.locator('.graph-canvas')).toBeVisible()
    await button(page, 'Back to notes').click()
    await page.keyboard.press('Control+Shift+l')
    await expect(page.locator('.study-view')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(body(page)).toBeVisible()
    await write(page, 'Written without any network.')
    await expect(source(page)).toHaveValue('Written without any network.')
    await saved(page)
    await page.reload()
    await expect(body(page)).toHaveText('Written without any network.')
    await context.setOffline(false)
  })
})
