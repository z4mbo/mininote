import { test, expect, type Page } from '@playwright/test'
import { body, button, start, title } from './helpers'

const notes = (page: Page) => button(page, 'Notes')
const assistant = (page: Page) => button(page, 'Assistant')
const expanded = async (page: Page, left: boolean, right: boolean) => {
  await expect(notes(page)).toHaveAttribute('aria-expanded', String(left))
  await expect(assistant(page)).toHaveAttribute('aria-expanded', String(right))
}

test('starts on the page, and each corner opens and closes its own leaf', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await start(page)
  await expanded(page, false, false)
  await expect(page.locator('.sidebar')).toBeHidden()
  await expect(page.locator('.assistant')).toHaveCount(0)
  const wide = (await page.locator('.work-area').boundingBox())!
  expect([wide.x, wide.width]).toEqual([0, 1440])

  const spot = await notes(page).boundingBox()
  await notes(page).click()
  await assistant(page).click()
  await expanded(page, true, true)
  expect(await notes(page).boundingBox()).toEqual(spot)
  const paper = (await page.locator('.paper').boundingBox())!
  expect(paper.width).toBeGreaterThan(600)

  // The shelf turns the page without closing the assistant beside it.
  await page.locator('.sidebar').getByRole('button', { name: 'Ideas' }).click()
  await expect(title(page)).toHaveValue('Ideas')
  await expanded(page, true, true)
  await expect(page.locator('.ai-context').first()).toContainText('Ideas')

  await notes(page).click()
  await assistant(page).click()
  await expanded(page, false, false)
  await page.reload()
  await expect(body(page)).toBeVisible()
  await expanded(page, false, false)
})

test('bracket shortcuts work while writing, and history keeps its own keys', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await start(page)
  await body(page).click()
  await page.keyboard.press('Control+BracketLeft')
  await expanded(page, true, false)
  await page.keyboard.press('Control+BracketRight')
  await expanded(page, true, true)
  await page.keyboard.press('Control+BracketRight')
  await page.locator('.sidebar').getByRole('button', { name: 'Ideas' }).click()
  await page.keyboard.press('Control+Alt+BracketLeft')
  await expect(title(page)).toHaveValue('Kyoto in spring')
  await page.keyboard.press('Control+Alt+BracketRight')
  await expect(title(page)).toHaveValue('Ideas')
  await page.keyboard.press('Control+BracketLeft')
  await expanded(page, false, false)
})

test('one leaf at a time on a phone, and the visible edge returns to the page', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await start(page)
  await notes(page).click()
  await expect(page.locator('.sidebar')).toBeVisible()
  await page.mouse.click(375, 500)
  await expect(page.locator('.sidebar')).toBeHidden()
  await assistant(page).click()
  await expect(page.getByLabel('AI instructions')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.locator('.assistant')).toHaveCount(0)
  await expect(assistant(page)).toBeFocused()
  await notes(page).click()
  await page.locator('.sidebar').getByRole('button', { name: 'Ideas' }).click()
  await expect(title(page)).toHaveValue('Ideas')
  await expect(page.locator('.sidebar')).toBeHidden()
})

// Real touches need a device. These are the events a browser sends for one.
async function drag(page: Page, from: number, to: number, end = true) {
  await page.evaluate(
    async ([from, to, end]) => {
      // Once it moves, the browser sends a captured touch to the desk.
      let target = document.elementFromPoint(from, 420)!
      const send = (type: string, x: number) =>
        target.dispatchEvent(
          new PointerEvent(type, {
            pointerId: 7,
            pointerType: 'touch',
            isPrimary: true,
            bubbles: true,
            cancelable: true,
            clientX: x,
            clientY: 420,
          }),
        )
      const frame = () => new Promise((done) => requestAnimationFrame(done))
      send('pointerdown', from)
      target = document.querySelector('.workspace')!
      for (let i = 1; i <= 10; i++) {
        send('pointermove', from + ((to - from) * i) / 10)
        await frame()
      }
      if (end) send('pointerup', to)
    },
    [from, to, end] as const,
  )
}
const edge = async (page: Page) => (await page.locator('.work-area').boundingBox())!.x

test('a finger carries the sheet both ways, and a short pull lets it fall back', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await start(page)
  await drag(page, 60, 200, false)
  expect(await edge(page)).toBeGreaterThan(110)
  expect(await edge(page)).toBeLessThan(145)
  await expect(page.locator('.sidebar')).toBeVisible()
  await page.locator('.workspace').dispatchEvent('pointercancel', { pointerId: 7, isPrimary: true })
  await expect.poll(() => edge(page)).toBe(0)
  await expect(page.locator('.sidebar')).toBeHidden()

  await drag(page, 60, 300)
  await expect.poll(() => edge(page)).toBe(320)
  await expect(notes(page)).toHaveAttribute('aria-expanded', 'true')

  await drag(page, 360, 120)
  await expect.poll(() => edge(page)).toBe(0)
  await expect(page.locator('.sidebar')).toBeHidden()

  await drag(page, 340, 90)
  await expect.poll(() => edge(page)).toBe(-364)
  await expect(page.locator('.assistant')).toBeVisible()
  await drag(page, 100, 330)
  await expect.poll(() => edge(page)).toBe(0)
  await expect(page.locator('.assistant')).toHaveCount(0)
  await expect(page.locator('.workspace')).not.toHaveAttribute('data-sliding')
})

test('a sideways trackpad swipe opens one leaf, and up and down never does', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await start(page)
  const swipe = (deltaX: number, deltaY = 0) =>
    page.evaluate(
      ([deltaX, deltaY]) => {
        for (let i = 0; i < 12; i++)
          document
            .querySelector('.paper')!
            .dispatchEvent(new WheelEvent('wheel', { deltaX, deltaY, bubbles: true }))
      },
      [deltaX, deltaY],
    )
  await swipe(8, 30)
  await expanded(page, false, false)
  await page.waitForTimeout(220)
  await swipe(-30)
  await expanded(page, true, false)
  await page.waitForTimeout(220)
  await swipe(30)
  await expanded(page, false, false)
})

test('the margin quotes the vault, lights the passage and stages a question', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await start(page)
  await assistant(page).click()
  const sparks = page.locator('.sparks article')
  await expect(sparks).toHaveCount(3)
  await expect(sparks.first()).toContainText('Bring the pocket notebook from Travel photography.')
  await expect(page.locator('.spark-thread')).toHaveCSS('opacity', '1')
  await button(page, 'Continue this thought').click()
  await expect(page.getByLabel('AI instructions')).toHaveValue(/getting lost\.”$/)
  await expect(page.getByLabel('AI instructions')).toBeFocused()
  await button(page, 'Link these notes').click()
  await expect(page.getByRole('dialog', { name: 'Find connections' })).toBeVisible()
  await page.keyboard.press('Escape')
  await sparks.first().getByRole('button', { name: 'Open' }).click()
  await expect(title(page)).toHaveValue('Evening walk')
})

test('the thread answers from both ends, on the page and in the margin', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await start(page)
  await assistant(page).click()
  const sparks = page.locator('.sparks article')
  await expect(page.locator('.spark-thread')).toHaveCSS('opacity', '1')
  await expect(sparks.nth(2)).toHaveClass('near')
  const line = () => page.locator('.spark-thread path').getAttribute('d')
  await page.mouse.move(700, 20)
  await page.waitForTimeout(1200) // the sheet and the line come to rest
  const quote = await line()

  const task = body(page).getByText('Walk the Philosopher’s Path', { exact: true })
  // An open task must not look done once its words are highlighted.
  await expect(task).toHaveCSS('text-decoration-line', 'none')
  await task.hover({ position: { x: 24, y: 12 } })
  await expect(sparks.nth(1)).toHaveClass('near')
  await expect.poll(line).not.toBe(quote)
  await sparks.nth(2).hover()
  await expect(sparks.nth(2)).toHaveClass('near')
  await expect.poll(line).toBe(quote)

  await task.click({ position: { x: 24, y: 12 } })
  await expect(sparks.nth(1)).toHaveClass('near')

  // The first remark cites words below the fold. Picking it brings them up.
  const words = body(page).getByText('A pocket notebook')
  await sparks.first().getByTitle('Show on the page').click()
  await expect(words).toBeInViewport()
  await expect(sparks.first()).toHaveClass('near')
})

test('a slash lists the commands, narrows them, and keeps what was written', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await start(page)
  await assistant(page).click()
  const field = page.getByLabel('AI instructions')
  const rows = page.locator('.ai-commands button')
  await field.pressSequentially('/')
  await expect(rows).toHaveCount(6)
  await page.keyboard.press('ArrowDown')
  await expect(rows.nth(1)).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(rows).toHaveCount(0)
  await expect(field).toHaveValue('')
  await expect(field).toBeFocused()
  await expect(page.locator('.assistant')).toBeVisible()

  await field.pressSequentially('/quiz')
  await expect(rows).toHaveCount(1)
  await page.keyboard.press('Enter')
  await expect(page.locator('.ai-welcome h3')).toHaveText('Generate a quiz')
  await expect(field).toHaveValue('')
  await button(page, 'All AI actions').click()
  await field.fill('A walk along the canal')
  await button(page, 'Commands').click()
  await rows.filter({ hasText: 'Create a note' }).click()
  await expect(field).toHaveValue('A walk along the canal')
})

test('a finger can star the open page from the index', async ({ browser, baseURL }) => {
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 820, height: 1180 },
    hasTouch: true,
    serviceWorkers: 'block',
  })
  const page = await context.newPage()
  await start(page)
  await notes(page).tap()
  const shelf = page.locator('.sidebar')
  const star = (name: string) => shelf.getByRole('button', { name, exact: true })
  await expect(star('Remove favorite')).toHaveCSS('opacity', /^[01]$/)
  await star('Remove favorite').tap()
  await expect(star('Add favorite')).toHaveAttribute('aria-pressed', 'false')
  await star('Add favorite').tap()
  await expect(star('Remove favorite')).toHaveAttribute('aria-pressed', 'true')
  await context.close()
})

test('a panel opens without a ring on its way out, and Tab finds it', async ({ page }) => {
  await start(page)
  await page.keyboard.press('Control+,')
  const dialog = page.getByRole('dialog', { name: 'Settings' })
  const close = dialog.getByRole('button', { name: 'Close' })
  await expect(dialog).toBeFocused()
  await expect(close).toHaveCSS('border-radius', '50%')
  await page.keyboard.press('Tab')
  await expect(close).toBeFocused()
  await expect(close).toHaveCSS('outline-style', 'solid')
})

test('graph and study are sheets on the same desk, with one way back', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await start(page)
  await notes(page).click()
  const shelf = page.locator('.sidebar')
  for (const [name, view] of [
    ['Graph', '.graph-view'],
    ['Study', '.study-view'],
  ]) {
    await shelf.getByRole('button', { name, exact: true }).last().click()
    await expect(page.locator(view)).toBeVisible()
    await expect(notes(page)).toHaveAttribute('aria-expanded', 'true')
  }
  await button(page, 'Back to notes').click()
  await expect(body(page)).toBeVisible()
  await button(page, 'More').click()
  await button(page, 'Trash').click()
  await expect(page.getByRole('dialog', { name: 'Trash' })).toBeVisible()
})
