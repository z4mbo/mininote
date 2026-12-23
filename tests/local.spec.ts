import { test, expect, type Page } from '@playwright/test'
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

test('a title still being typed is saved with its note, and before it is left', async ({
  page,
}) => {
  await start(page)
  await button(page, 'Notes').click()
  await page.locator('.note-row', { hasText: 'Packing list' }).first().click()
  await expect(title(page)).toHaveValue('Packing list')
  await title(page).press('Home')
  await page.keyboard.type('My ')
  await saved(page)
  // The caret stays where it was, and so does a space at the end.
  await page.keyboard.type('own ')
  await expect(title(page)).toHaveValue('My own Packing list')
  await page.keyboard.press('Control+a')
  await page.keyboard.type('Things ')
  await page.keyboard.press('Control+s')
  await page.keyboard.type('to pack')
  await expect(title(page)).toHaveValue('Things to pack')

  // Back and forward never take the focus from the title first.
  await page.keyboard.press('Control+Alt+BracketLeft')
  await expect(title(page)).toHaveValue('Kyoto in spring')
  await page.keyboard.press('Control+Alt+BracketRight')
  await expect(title(page)).toHaveValue('Things to pack')

  // A name that is taken is never called saved, and stays to be changed.
  await title(page).fill('Travel photography')
  await title(page).press('Control+s')
  await expect(page.locator('.toast')).toHaveText('A note with that name already exists here.')
  await expect(title(page)).toBeFocused()
  await expect(title(page)).toHaveValue('Travel photography')
  await title(page).fill('Things for the trip')
  await page.reload()
  await expect(title(page)).toHaveValue('Things for the trip')
})

test('writing goes on in the copy that keeps it apart from another tab', async ({
  context,
  page,
}) => {
  await context.addInitScript(() => {
    Object.defineProperty(window, 'BroadcastChannel', { value: undefined })
  })
  await start(page)
  await newNote(page, 'Shared by two')
  await write(page, 'Mine: ')
  await saved(page)
  const other = await context.newPage()
  await start(other)
  await write(page, 'The first tab was here.')
  await saved(page)
  await other.locator('.paper textarea.source, .paper .prose').first().click()
  await other.keyboard.press('Control+End')
  await other.keyboard.type('and nothing I type here is lost.', { delay: 25 })
  await expect(title(other)).toHaveValue('Shared by two (local copy)')
  await expect(body(other)).toHaveText(/and nothing I type here is lost\.$/)
})

test('the last words before an instant reload are still there', async ({ page }) => {
  await start(page)
  await newNote(page, 'Late')
  await write(page, 'Early words.')
  await saved(page)
  await source(page).evaluate((area: HTMLTextAreaElement) => {
    // Nothing more reaches the database of this page.
    IDBDatabase.prototype.transaction = () => {
      throw Error('closing')
    }
    area.setRangeText(' And the last ones.', area.value.length, area.value.length)
    area.dispatchEvent(new InputEvent('input', { bubbles: true }))
  })
  // The save has failed by now, and says so.
  await expect(page.locator('.notice')).toBeVisible()
  await page.reload()
  await expect(title(page)).toHaveValue('Late')
  await expect(page.locator('.paper')).toContainText('And the last ones.')
})

test('every note that could not be saved comes back, also one that is no longer open', async ({
  page,
}) => {
  await start(page)
  await newNote(page, 'First')
  await write(page, 'Early words.')
  await saved(page)
  await page.evaluate(() => {
    IDBDatabase.prototype.transaction = () => {
      throw Error('full')
    }
  })
  await write(page, 'Words of the first.')
  await expect(page.locator('.notice')).toBeVisible()
  await newNote(page, 'Second')
  await write(page, 'Words of the second.')
  await page.reload()
  await expect(body(page)).toBeVisible()
  for (const name of ['First', 'Second']) {
    const words = await find(page, `"Words of the ${name.toLowerCase()}"`)
    await expect(words).toHaveCount(1)
    await words.first().click()
    await expect(title(page)).toHaveValue(name)
  }
  // They are ordinary notes again, saved once.
  await saved(page)
  await page.reload()
  await expect(title(page)).toHaveValue('Second')
  expect(await page.evaluate(() => localStorage.getItem('mini:late'))).toBe('[]')
})

const late = (page: Page) => page.evaluate(() => localStorage.getItem('mini:late'))

// With the history refused as well, the words come back in a note of their own.
for (const refused of ['notes', 'notes versions'])
  test(`words read back stay on record while the database refuses ${refused}`, async ({ page }) => {
    await page.addInitScript(() => {
      const { put } = IDBObjectStore.prototype
      IDBObjectStore.prototype.put = function (...args) {
        if (sessionStorage.getItem('refused')?.split(' ').includes(this.name))
          throw new DOMException('Full', 'QuotaExceededError')
        return put.apply(this, args)
      }
    })
    await start(page)
    await newNote(page, 'Late')
    await write(page, 'Early words.')
    await saved(page)
    await page.evaluate((names) => sessionStorage.setItem('refused', names), refused)
    await write(page, 'And the last ones.')
    await expect(page.locator('.notice')).toBeVisible()
    await page.reload()
    await expect(page.locator('.notice')).toContainText('Storage is full')
    // Looked at before this page closes, which would write the record again.
    expect(await late(page)).toContain('And the last ones.')
    await expect(await find(page, '"And the last ones"')).toHaveCount(1)
    await page.keyboard.press('Escape')

    await page.evaluate(() => sessionStorage.removeItem('refused'))
    await button(page, 'Retry save').click()
    await expect.poll(() => late(page)).toBe('[]')
    await page.reload()
    await expect(body(page)).toBeVisible()
    await expect(await find(page, '"And the last ones"')).toHaveCount(1)
  })

for (const left of ['beforeunload', 'visibilitychange'])
  test(`a note deleted after ${left} without leaving stays deleted`, async ({ page }) => {
    await start(page)
    await newNote(page, 'Nearly left')
    await write(page, 'Early words.')
    await saved(page)
    const record = await source(page).evaluate((area: HTMLTextAreaElement, type) => {
      area.setRangeText(' And more.', area.value.length, area.value.length)
      area.dispatchEvent(new InputEvent('input', { bubbles: true }))
      if (type === 'beforeunload') window.dispatchEvent(new Event(type, { cancelable: true }))
      else {
        Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true })
        document.dispatchEvent(new Event(type))
        Reflect.deleteProperty(document, 'visibilityState')
      }
      return localStorage.getItem('mini:late')
    }, left)
    expect(record).toContain('And more.')
    await expect.poll(() => late(page)).toBe('[]')

    await button(page, 'Note options').click()
    await button(page, 'Move to trash').click()
    await button(page, 'Notes').click()
    await button(page, 'More').click()
    await button(page, 'Trash').click()
    await button(page, 'Delete Nearly left forever').click()
    await button(page, 'Delete forever').click()
    await expect(page.getByText('No notes in the trash')).toBeVisible()
    await page.reload()
    await expect(body(page)).toBeVisible()
    await expect(await find(page, '"Early words"')).toHaveCount(0)
  })

test('the caret stays beside its words when another tab rewrites the note', async ({
  context,
  page,
}) => {
  await start(page)
  await newNote(page, 'Shared by two')
  await write(page, 'One.\n\nTwo.\n\nThree.')
  await page.keyboard.press('Control+Shift+e')
  await saved(page)
  const other = await context.newPage()
  await start(other)
  await expect(title(other)).toHaveValue('Shared by two')
  await body(page).getByText('Two.').click()
  await page.keyboard.press('End')
  await write(other, 'One, and a word from elsewhere.\n\nTwo.\n\nThree.')
  await expect(body(page)).toContainText('elsewhere')
  await page.keyboard.type(' And mine.')
  await expect(body(page).locator('p').nth(1)).toHaveText('Two. And mine.')

  await page.keyboard.press('Control+Shift+e')
  await source(page).evaluate((area: HTMLTextAreaElement) => {
    const at = area.value.indexOf('Three.')
    area.setSelectionRange(at, at + 6)
  })
  await expect(source(other)).toHaveValue(/And mine\./)
  await source(other).fill('One again.\n\nTwo. And mine.\n\nThree.')
  await expect(source(page)).toHaveValue(/One again/)
  await page.keyboard.type('Four.')
  await expect(source(page)).toHaveValue('One again.\n\nTwo. And mine.\n\nFour.')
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
      { timeout: 20000 },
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
