import { test, expect, type Page } from '@playwright/test'
import { body, button, find, newNote, start, title, write } from './helpers'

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

test('a finger works the wide sheet of a tablet on its side', async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 820 })
  await start(page)
  await drag(page, 500, 620, false)
  expect(await edge(page)).toBeGreaterThan(90)
  expect(await edge(page)).toBeLessThan(125)
  await page.locator('.workspace').dispatchEvent('pointercancel', { pointerId: 7, isPrimary: true })
  await expect.poll(() => edge(page)).toBe(0)
  await drag(page, 500, 760)
  await expect.poll(() => edge(page)).toBe(292)
  await drag(page, 900, 640)
  await expect.poll(() => edge(page)).toBe(0)
  await drag(page, 700, 420)
  await expanded(page, false, true)
  await drag(page, 300, 560)
  await expanded(page, false, false)
})

test('a sheet caught on its way stays under the finger', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.setViewportSize({ width: 390, height: 844 })
  await start(page)
  const [before, after] = await page.evaluate(async () => {
    const desk = document.querySelector('.workspace')!
    const at = () => document.querySelector('.work-area')!.getBoundingClientRect().x
    const send = (type: string, clientX: number) =>
      desk.dispatchEvent(
        new PointerEvent(type, {
          pointerId: 7,
          pointerType: 'touch',
          isPrimary: true,
          bubbles: true,
          clientX,
          clientY: 420,
        }),
      )
    document.querySelector<HTMLElement>('.corner-notes')!.click()
    while (at() < 60) await new Promise((done) => requestAnimationFrame(done))
    send('pointerdown', 330)
    const before = at()
    send('pointermove', 318)
    return [before, at()]
  })
  expect(before).toBeLessThan(300)
  expect(Math.abs(after - before)).toBeLessThan(2)
})

test('a finger can start on code that has nowhere to scroll', async ({ browser, baseURL }) => {
  test.skip(browser.browserType().name() !== 'chromium', 'Real touches need its protocol.')
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    serviceWorkers: 'block',
  })
  const page = await context.newPage()
  await start(page)
  await newNote(page, 'Snippets')
  const long = 'wide '.repeat(40)
  await write(page, '```\nshort\n```\n\n```\n' + long + '\n```')
  await page.keyboard.press('Control+Shift+e')
  const finger = await context.newCDPSession(page)
  const touch = (type: string, x?: number, y?: number) =>
    finger.send('Input.dispatchTouchEvent', {
      type: type as 'touchStart',
      touchPoints: x === undefined ? [] : [{ x, y: y! }],
    })
  for (const [index, moved] of [
    [0, 120],
    [1, 0],
  ]) {
    const box = (await page.locator('.paper pre').nth(index).boundingBox())!
    const y = box.y + box.height / 2
    await touch('touchStart', 120, y)
    for (let x = 130; x <= 250; x += 10) await touch('touchMove', x, y)
    await expect.poll(async () => Math.abs((await edge(page)) - moved) < 12).toBe(true)
    await touch('touchEnd')
    if (moved) await page.keyboard.press('Escape')
    await expect.poll(() => edge(page)).toBe(0)
  }
  await context.close()
})

test('a tap right after a swipe still counts', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await start(page)
  await assistant(page).click()
  await expect.poll(() => edge(page)).toBe(-364)
  await drag(page, 100, 330)
  await notes(page).evaluate((e: HTMLElement) => {
    e.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch', bubbles: true }))
    e.click()
  })
  await expect(notes(page)).toHaveAttribute('aria-expanded', 'true')
})

for (const width of [1180, 820, 390])
  test(`a quick swipe back over a new view leaves no page to one side at ${width}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 820 })
    await start(page)
    const study = page.locator('.study-view')
    // Once opened, Study comes at once the next time.
    await page.keyboard.press('Control+Shift+l')
    await expect(study).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(study).toHaveCount(0)
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    // It arrives while the first swipe still carries the page.
    await drag(page, width * 0.2, width * 0.85)
    await page.keyboard.press('Control+Shift+l')
    await study.waitFor()
    await drag(page, width * 0.85, width * 0.3)
    await expect(page.locator('.workspace')).not.toHaveAttribute('data-sliding')
    await page.keyboard.press('Escape')
    await expect(study).toHaveCount(0)
    await expanded(page, false, false)
    await expect.poll(() => edge(page)).toBe(0)
    await expect(page.locator('.work-area')).not.toHaveAttribute('style', /./)
  })

test('a short pull on the assistant keeps what it made', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await start(page)
  await page.keyboard.press('Control+p')
  await page.getByLabel('Search commands').fill('quiz')
  await page.keyboard.press('Enter')
  await button(page, 'Create practice set').click()
  await expect(page.locator('.ai-deck')).toBeVisible()
  await drag(page, 100, 155, false)
  await page.locator('.workspace').dispatchEvent('pointercancel', { pointerId: 7, isPrimary: true })
  await expect(page.locator('.workspace')).not.toHaveAttribute('data-sliding')
  await expect.poll(() => edge(page)).toBe(-364)
  await expect(page.locator('.ai-deck')).toBeVisible()
})

test('a covered page is out of reach, and a smaller window keeps one leaf', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await start(page)
  await notes(page).click()
  await assistant(page).click()
  await expect(page.locator('.work-area')).not.toHaveAttribute('inert')
  await page.setViewportSize({ width: 1100, height: 900 })
  await expanded(page, false, true)
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(page.locator('.work-area')).toHaveAttribute('inert')
  await page.keyboard.press('Escape')
  await expect(page.locator('.work-area')).not.toHaveAttribute('inert')
  await notes(page).click()
  // The index is what the window is about now.
  await expect(page.locator('.sidebar')).toHaveRole('main')
  await expect(page.locator('.sidebar h1')).toHaveText('Notes')
  await body(page).evaluate((e) => e.focus())
  await expect(body(page)).not.toBeFocused()
  expect(await page.locator('.workspace').evaluate((e) => e.scrollLeft)).toBe(0)
})

test('a shortcut from the text gives the caret back', async ({ page }) => {
  await start(page)
  for (const width of [1440, 700]) {
    await page.setViewportSize({ width, height: 900 })
    await body(page).locator('p').first().click()
    await page.keyboard.press('End')
    for (const key of ['Control+BracketRight', 'Control+BracketLeft']) {
      await page.keyboard.press(key)
      await expect(body(page)).not.toBeFocused()
      await page.keyboard.press(key)
      await expect(body(page)).toBeFocused()
    }
    await page.keyboard.type('at ' + width)
    await expect(body(page).locator('p').first()).toHaveText(new RegExp('^The city.+at ' + width))
  }
})

test('a passage in hand stays with its own note', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await start(page)
  await notes(page).click()
  await page.locator('.sidebar').getByRole('button', { name: 'Ideas' }).click()
  await expect(title(page)).toHaveValue('Ideas')
  await body(page).locator('p').first().dblclick()
  await page.keyboard.press('Control+BracketRight')
  await expect(page.locator('.ai-context').first()).toContainText('Selection')
  await page.keyboard.press('Control+Alt+BracketLeft')
  await expect(title(page)).toHaveValue('Kyoto in spring')
  await expect(page.locator('.ai-context').first()).toContainText('Kyoto in spring')
})

test('on a phone the note menu fits, and the corners step aside while reading', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await start(page)
  await button(page, 'Note options').click()
  const menu = (await page.locator('.note-menu').boundingBox())!
  expect(menu.x).toBeGreaterThanOrEqual(0)
  expect(menu.x + menu.width).toBeLessThanOrEqual(320)
  await page.keyboard.press('Escape')

  await page.mouse.move(160, 400)
  await page.mouse.wheel(0, 200)
  await expect(notes(page)).toHaveCSS('opacity', '0')
  await expect(assistant(page)).toHaveCSS('opacity', '0')
  await page.mouse.wheel(0, -20)
  await expect(notes(page)).toHaveCSS('opacity', '1')
  await page.mouse.wheel(0, 120)
  await expect(notes(page)).toHaveCSS('opacity', '0')
  await page.mouse.wheel(0, 9999)
  await expect(notes(page)).toHaveCSS('opacity', '1')
})

test('the corners stay in sight when the app turns to a place, not the reader', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await start(page)
  await newNote(page, 'Harbour')
  await write(page, 'A line.\n\n'.repeat(60) + 'The lighthouse.\n\n' + 'A line.\n\n'.repeat(60))
  await (await find(page, 'packing')).first().click()
  await expect(title(page)).toHaveValue('Packing list')
  await (await find(page, 'lighthouse')).first().click()
  const top = () => page.locator('.document-scroll').evaluate((e) => e.scrollTop)
  await expect.poll(top).toBeGreaterThan(900)
  await expect(page.locator('.workspace')).not.toHaveAttribute('data-reading')
  await page.mouse.move(195, 420)
  await page.mouse.wheel(0, 200)
  await expect(page.locator('.workspace')).toHaveAttribute('data-reading')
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
  await button(page, 'Ask how to continue').click()
  await expect(page.getByLabel('AI instructions')).toHaveValue(/for getting lost\.”$/)
  await expect(page.getByLabel('AI instructions')).toBeFocused()
  await button(page, 'Link these notes').click()
  await expect(page.getByRole('dialog', { name: 'Related notes' })).toBeVisible()
  await page.keyboard.press('Escape')
  await sparks.first().getByRole('button', { name: 'Open' }).click()
  await expect(title(page)).toHaveValue('Evening walk')
  await expanded(page, false, true)
})

test('the thread answers from both ends, on the page and in the margin', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await start(page)
  await assistant(page).click()
  const sparks = page.locator('.sparks article')
  await expect(page.locator('.spark-thread')).toHaveCSS('opacity', '1')
  // It opens on what another note shares, not on what the page already says.
  await expect(sparks.first()).toHaveClass('near')
  const line = () => page.locator('.spark-thread path').getAttribute('d')
  await page.mouse.move(700, 20)
  // The sheet and the line come to rest.
  const settled = async () => {
    const before = await line()
    await page.waitForTimeout(300)
    return before === (await line())
  }
  await expect.poll(settled).toBe(true)
  const open = await line()

  const task = body(page).getByText('Walk the Philosopher’s Path', { exact: true })
  // An open task must not look done once its words are highlighted.
  await expect(task).toHaveCSS('text-decoration-line', 'none')
  await task.hover({ position: { x: 24, y: 12 } })
  await expect(sparks.nth(1)).toHaveClass('near')
  await expect.poll(line).not.toBe(open)
  await sparks.first().hover()
  await expect(sparks.first()).toHaveClass('near')
  await expect.poll(line).toBe(open)

  await task.click({ position: { x: 24, y: 12 } })
  await expect(sparks.nth(1)).toHaveClass('near')

  // Picking a remark whose words have gone by brings them back.
  const words = body(page).getByText('with a pocket notebook')
  await page.locator('.document-scroll').evaluate((e) => e.scrollTo(0, e.scrollHeight))
  await expect(words).not.toBeInViewport()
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
  await button(page, 'All commands').click()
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
  const star = shelf.getByRole('button', { name: 'Favorite', exact: true })
  await expect(star).toHaveCSS('opacity', /^[01]$/)
  await star.tap()
  await expect(star).toHaveAttribute('aria-pressed', 'false')
  await star.tap()
  await expect(star).toHaveAttribute('aria-pressed', 'true')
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
    await expect(page).toHaveTitle(name + ' — Mininote')
  }
  await button(page, 'Back to notes').click()
  await expect(body(page)).toBeVisible()
  await expect(page).toHaveTitle('Kyoto in spring — Mininote')
  await button(page, 'More').click()
  await button(page, 'Trash').click()
  await expect(page.getByRole('dialog', { name: 'Trash' })).toBeVisible()
})

test('a view is laid over the page, never over an empty desk', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await start(page)
  for (const key of ['Control+g', 'Control+Shift+l']) {
    await page.evaluate(() => {
      const seen = ((globalThis as unknown as { seen: number[] }).seen = [] as number[])
      const look = () => {
        // How much of the desk the page or the view hides in this frame.
        seen.push(
          Math.max(
            ...[...document.querySelectorAll('.work-area, .graph-view, .study-view')].map((e) => {
              const { visibility, opacity } = getComputedStyle(e)
              return e.clientWidth && visibility === 'visible' ? Number(opacity) : 0
            }),
          ),
        )
        if (seen.length < 60) requestAnimationFrame(look)
      }
      look()
    })
    await page.keyboard.press(key)
    await expect(page.locator(key === 'Control+g' ? '.graph-view' : '.study-view')).toBeVisible()
    await expect(page.locator('.work-area')).toBeHidden()
    expect(
      await page.evaluate(() => Math.min(...(globalThis as unknown as { seen: number[] }).seen)),
    ).toBeGreaterThan(0.9)
    await page.keyboard.press('Escape')
    await expect(body(page)).toBeVisible()
  }
})

test('a view on its way out is only a picture, and may be called back', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 })
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await start(page)
  const old = page.locator('main.leaving')
  for (const [key, view, name] of [
    ['g', '.graph-view', 'Graph'],
    ['L', '.study-view', 'Study'],
  ]) {
    await page.keyboard.press(key === 'g' ? 'Control+g' : 'Control+Shift+l')
    await expect(page.getByRole('heading', { name, level: 1 })).toBeFocused()
    await expect(page.locator('.work-area')).toBeHidden()
    // In one go, since the picture is there for half a second only.
    const seen = await page.evaluate(async (view) => {
      const frame = () => new Promise((done) => requestAnimationFrame(done))
      const sheet = document.querySelector<HTMLElement>('.work-area')!
      document.activeElement!.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
      )
      await frame()
      const copy = document.querySelector<HTMLElement>(view)!
      const touch = (type: string, clientX: number) =>
        sheet.dispatchEvent(
          new PointerEvent(type, {
            pointerId: 7,
            pointerType: 'touch',
            isPrimary: true,
            bubbles: true,
            clientX,
            clientY: 500,
          }),
        )
      const before = copy.style.translate
      touch('pointerdown', 60)
      touch('pointermove', 90)
      touch('pointermove', 140)
      const result = {
        leaving: copy.matches('main.leaving[inert][aria-hidden]'),
        focus: !copy.contains(document.activeElement) && document.activeElement !== document.body,
        page: getComputedStyle(sheet).visibility + sheet.inert,
        moved: [sheet.style.translate, copy.style.translate === before],
        headings: [...document.querySelectorAll('h1')].filter((h) => !h.closest('[inert]')).length,
      }
      touch('pointermove', 60)
      touch('pointercancel', 60)
      return result
    }, view)
    expect(seen).toEqual({
      leaving: true,
      focus: true,
      page: 'visiblefalse',
      moved: ['50px', true],
      headings: 1,
    })
    await expect(page).toHaveTitle('Kyoto in spring — Mininote')
    await expect(old).toHaveCount(0)
  }

  // Closed and called back at once, it is a new sheet that has the keyboard.
  await page.keyboard.press('Control+g')
  for (const key of ['Escape', 'Control+g']) await page.keyboard.press(key)
  const graph = page.locator('.graph-view:not(.leaving)')
  await expect(graph.getByRole('heading', { level: 1 })).toBeFocused()
  await expect(page).toHaveTitle('Graph — Mininote')
  await expect(old).toHaveCount(0)
  await expect(page.locator('.work-area')).toBeHidden()
  await page.keyboard.press('Escape')
  await expect(page.locator('.graph-view')).toHaveCount(0)
  await expect(body(page)).toBeVisible()
})

test('the theme turns in one frame, and motion is back after it', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference', colorScheme: 'light' })
  await start(page)
  const root = page.locator('html')
  await page.evaluate(() =>
    document.addEventListener('transitionrun', (e) => {
      if (/color/.test(e.propertyName)) document.body.dataset.faded = e.propertyName
    }),
  )
  await page.emulateMedia({ reducedMotion: 'no-preference', colorScheme: 'dark' })
  await expect(root).toHaveAttribute('data-theme', 'dark')
  await expect(root).not.toHaveAttribute('data-turning')
  await expect(page.locator('body')).not.toHaveAttribute('data-faded')
  await button(page, 'Notes').hover()
  await expect(page.locator('body')).toHaveAttribute('data-faded')
})
