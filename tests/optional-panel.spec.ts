// Blocks the hashed files of the production bundle, so it needs a fresh build. Files are found by
// the names Calendar, Graph and Assistant. The lowercase assistant-*.js is another, shared file.
import { test as base, expect, type Page } from '@playwright/test'
import { body, newNote, saved, title } from './helpers'

// Every test: no uncaught error, and nothing asked of an API or another site.
const test = base.extend<{ contained: void }>({
  contained: [
    async ({ page, context, baseURL }, use) => {
      const errors: string[] = []
      const outside: string[] = []
      page.on('pageerror', (error) => errors.push(error.message))
      await context.route(
        ({ protocol, origin, pathname }) =>
          protocol.startsWith('http') &&
          (origin !== new URL(baseURL!).origin || pathname.startsWith('/api/')),
        (route) => {
          outside.push(route.request().url())
          return route.abort()
        },
      )
      await use()
      await page.unrouteAll({ behavior: 'ignoreErrors' })
      expect(errors).toEqual([])
      expect(outside).toEqual([])
    },
    { auto: true },
  ],
})

// The early ones are fetched ahead of time, before anybody asks for them.
const features = [
  {
    name: 'Calendar',
    keys: 'Control+Alt+d',
    early: false,
    panel: (page: Page) => page.getByRole('dialog', { name: 'Calendar', exact: true }),
  },
  {
    name: 'Graph',
    keys: 'Control+g',
    early: true,
    panel: (page: Page) => page.getByLabel('Graph view', { exact: true }),
  },
  {
    name: 'Assistant',
    keys: 'Control+j',
    early: true,
    panel: (page: Page) => page.getByLabel('AI instructions', { exact: true }),
  },
]
type Feature = (typeof features)[number]
const kinds = ['js', 'css'] as const
const built = (name: string, kind: (typeof kinds)[number]) =>
  new RegExp(`^/assets/${name}-[\\w-]+\\.${kind}$`)

// Holds every request for one built file until the test decides about it.
async function gate(page: Page, file: RegExp) {
  const asked: string[] = []
  let down = false
  let decide!: () => void
  const decided = new Promise<void>((done) => (decide = done))
  await page.route(
    (url) => file.test(url.pathname),
    async (route) => {
      asked.push(route.request().url())
      await decided
      await (down ? route.abort() : route.continue())
    },
  )
  const answer = (refuse: boolean) => () => {
    down = refuse
    decide()
  }
  return { asked, fail: answer(true), release: answer(false) }
}
type Gate = Awaited<ReturnType<typeof gate>>

async function open(page: Page) {
  // A stylesheet that is held may hold the load event as well.
  await page.goto('/app', { waitUntil: 'domcontentloaded' })
  await expect(body(page)).toBeVisible()
  await newNote(page, 'Harbour')
  await expect(body(page)).toBeFocused()
  await page.keyboard.type('First words.')
}

async function ask(page: Page, { keys, early }: Feature, { asked }: Gate) {
  const requested = () => expect.poll(() => asked.length).toBeGreaterThan(0)
  if (early) await requested()
  await page.keyboard.press(keys)
  await requested()
}

// Says which part is missing, in words for somebody who came to write.
const apology = (page: Page, name: string) =>
  page
    .getByRole('status')
    .filter({ visible: true, hasText: new RegExp(name, 'i') })
    .filter({
      hasText:
        /could(n.t| not)|can(.t|not)|did(n.t| not)|unable|unavailable|(isn.t|not) (open|load|available|ready)/i,
      hasNotText:
        /chunk|modul|\bimport|preload|stylesheet|\bcss\b|\bjs\b|javascript|https?:|\/assets|undefined|exception|typeerror|failed to fetch/i,
    })
    .first()

for (const feature of features)
  for (const kind of kinds) {
    const { name, keys, panel } = feature

    test(`writing goes on while the ${kind} of ${name} is awaited and after it fails`, async ({
      page,
    }) => {
      const file = await gate(page, built(name, kind))
      await open(page)
      const editor = (await body(page).elementHandle())!
      await ask(page, feature, file)
      await page.keyboard.type(' While waiting.')
      await expect(page.getByRole('status').filter({ hasText: `Opening ${name}` })).toBeVisible()
      await expect(page.locator('.work-area[inert]')).toHaveCount(0)
      await expect(body(page)).toHaveText('First words. While waiting.')
      await title(page).press('End')
      await page.keyboard.type(' at dusk')

      file.fail()
      await expect(apology(page, name)).toBeVisible()
      await expect(panel(page)).toHaveCount(0)
      // The same editor, not one that was built again.
      expect(await editor.evaluate((node) => node.isConnected)).toBe(true)
      await expect(title(page)).toBeFocused()
      await expect(title(page)).toHaveValue('Harbour at dusk')
      await page.keyboard.type(' again')
      await expect(title(page)).toHaveValue('Harbour at dusk again')
      // Enter leads to the start of the words.
      await page.keyboard.press('Enter')
      await expect(body(page)).toBeFocused()
      await page.keyboard.type('Later. ')
      await expect(body(page)).toHaveText('Later. First words. While waiting.')
      await expect(title(page)).toHaveValue('Harbour at dusk again')
    })

    test(`${name} opens when it is asked for again after its ${kind} failed`, async ({ page }) => {
      const file = await gate(page, built(name, kind))
      file.fail()
      await open(page)
      const editor = (await body(page).elementHandle())!
      await ask(page, feature, file)
      await expect(apology(page, name)).toBeVisible()

      file.release()
      await page.keyboard.press(keys)
      await expect(panel(page)).toBeVisible()
      // It never opens without its looks.
      expect(
        await page.evaluate(
          (pattern) =>
            [...document.styleSheets].some(
              ({ href, cssRules }) =>
                href && new RegExp(pattern).test(new URL(href).pathname) && cssRules.length > 0,
            ),
          built(name, 'css').source,
        ),
      ).toBe(true)
      expect(await editor.evaluate((node) => node.isConnected)).toBe(true)
      await expect(title(page)).toHaveValue('Harbour')
      await expect(body(page)).toHaveText('First words.')
    })
  }

for (const feature of features.filter(({ name }) => name !== 'Assistant'))
  test(`Escape calls off ${feature.name}, also when it arrives later`, async ({ page }) => {
    const { name, keys, panel } = feature
    await page.clock.install()
    const file = await gate(page, built(name, 'js'))
    await open(page)
    await ask(page, feature, file)
    await page.keyboard.type(' While waiting.')
    await page.keyboard.press('Escape')
    await page.keyboard.type(' Never mind.')

    file.release()
    // The same module, so this returns once the late part has arrived and run.
    await page.addScriptTag({ type: 'module', url: file.asked[0] })
    // React may hold a late part back for a moment. This moves its clock and waits for nothing.
    await page.clock.runFor(1000)
    await page.keyboard.type(' Still here.')
    await expect(body(page)).toHaveText('First words. While waiting. Never mind. Still here.')
    await expect(panel(page)).toHaveCount(0)

    // Only that one request was called off.
    await page.keyboard.press(keys)
    await expect(panel(page)).toBeVisible()
  })

for (const feature of features.filter(({ name }) => name !== 'Calendar'))
  test(`${feature.name} stays closed when its keys are pressed twice before it is here`, async ({
    page,
  }) => {
    const { name, keys, panel } = feature
    const file = await gate(page, built(name, 'js'))
    await open(page)
    await ask(page, feature, file)
    await expect(page.getByRole('status').filter({ hasText: `Opening ${name}` })).toBeVisible()
    await page.keyboard.press(keys)
    await expect(page.getByRole('status').filter({ hasText: `Opening ${name}` })).toHaveCount(0)
    file.release()
    await page.addScriptTag({ type: 'module', url: file.asked[0] })
    await page.keyboard.type(' Still here.')
    await expect(body(page)).toHaveText('First words. Still here.')
    await expect(panel(page)).toHaveCount(0)
    await page.keyboard.press(keys)
    await expect(panel(page)).toBeVisible()
  })

test('Escape gives a changed title back before it calls off a part', async ({ page }) => {
  const calendar = features[0]
  const file = await gate(page, built(calendar.name, 'js'))
  await open(page)
  await ask(page, calendar, file)
  const opening = page.getByRole('status').filter({ hasText: 'Opening Calendar' })
  await expect(opening).toBeVisible()
  await title(page).press('End')
  await page.keyboard.type(' at dusk')
  await page.keyboard.press('Escape')
  await expect(title(page)).toHaveValue('Harbour')
  await expect(opening).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(opening).toHaveCount(0)
  await expect(title(page)).toBeFocused()
})

test('a part that arrives after somebody went to another note stays closed', async ({ page }) => {
  const calendar = features[0]
  const file = await gate(page, built(calendar.name, 'js'))
  await open(page)
  await ask(page, calendar, file)
  await newNote(page, 'Lighthouse')
  file.release()
  await page.addScriptTag({ type: 'module', url: file.asked[0] })
  await page.keyboard.type('Other words.')
  await expect(body(page)).toHaveText('Other words.')
  await expect(calendar.panel(page)).toHaveCount(0)
})

test('words that storage refused outlive a failed part and an ordinary reload', async ({
  page,
}) => {
  const graph = features.find(({ name }) => name === 'Graph')!
  const file = await gate(page, built(graph.name, 'js'))
  file.fail()
  await open(page)
  await saved(page)
  await page.evaluate(() => {
    // Lasts until the reload.
    IDBDatabase.prototype.transaction = () => {
      throw new DOMException('Full', 'QuotaExceededError')
    }
  })
  await page.keyboard.type(' Refused words.')
  await expect(page.locator('.notice')).toBeVisible()
  await ask(page, graph, file)
  await expect(apology(page, graph.name)).toBeVisible()
  // The page still objects to being closed. This event also puts the words down, so more follow it.
  expect(
    await page.evaluate(() => dispatchEvent(new Event('beforeunload', { cancelable: true }))),
  ).toBe(false)
  await page.keyboard.type(' Last words.')
  await expect(body(page)).toHaveText('First words. Refused words. Last words.')
  await title(page).press('End')
  await page.keyboard.type(' at dusk')

  await page.reload({ waitUntil: 'domcontentloaded' })
  await expect(title(page)).toHaveValue('Harbour at dusk')
  await expect(body(page)).toHaveText('First words. Refused words. Last words.')
})
