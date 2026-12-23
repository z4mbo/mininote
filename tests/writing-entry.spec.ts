import { test, expect, type Page } from '@playwright/test'
import { body, button, newNote, saved, settled, source, start, title, write } from './helpers'

const name = (page: Page) => page.getByLabel('New note title')
const dialog = (page: Page, label: string) => page.getByRole('dialog', { name: label, exact: true })
// Every file kept in this browser, whatever the page shows.
const files = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<{ path: string; text: string }[]>((done, fail) => {
        const open = indexedDB.open('mininote')
        open.onerror = () => fail(open.error)
        open.onsuccess = () => {
          const all = open.result.transaction('notes').objectStore('notes').getAll()
          all.onerror = () => fail(all.error)
          all.onsuccess = () => {
            open.result.close()
            done(all.result)
          }
        }
      }),
  )
const paths = async (page: Page) => (await files(page)).map((n) => n.path).sort()

test('Start writing opens on the title, and Enter leads to the first line', async ({ page }) => {
  // What stands on the page in the moment the app first draws it.
  await page.addInitScript(() => {
    new MutationObserver((_, observer) => {
      if (!document.querySelector('.document-scroll')) return
      observer.disconnect()
      Object.assign(window, { ready: !!document.querySelector('dialog.compose-note[open]') })
    }).observe(document, { childList: true, subtree: true })
  })
  await page.goto('/app?new=1')
  await expect(name(page)).toBeFocused()
  expect(await page.evaluate(() => (window as unknown as { ready: boolean }).ready)).toBe(true)
  await expect(page).toHaveURL(/\/app$/)
  await page.keyboard.type('A quiet start')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(title(page)).toHaveValue('A quiet start')
  await expect(body(page)).toBeFocused()
  await page.keyboard.type('The first line.')
  await saved(page)
  await page.reload()
  await expect(title(page)).toHaveValue('A quiet start')
  await expect(body(page)).toHaveText('The first line.')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(await paths(page)).toEqual(['A quiet start.md'])
})

// Every key is on its way before the page has answered the first, as when
// somebody types on without looking. Waiting for the focus would hide lost letters.
async function burst(page: Page, key: 'Enter' | 'Source', text: string) {
  if (page.context().browser()!.browserType().name() !== 'chromium') {
    await page.keyboard.press(key === 'Enter' ? key : 'Control+Shift+e')
    return page.keyboard.type(text)
  }
  const cdp = await page.context().newCDPSession(page)
  const first =
    key === 'Enter'
      ? { key, code: key, windowsVirtualKeyCode: 13, text: '\r' }
      : { key: 'E', code: 'KeyE', windowsVirtualKeyCode: 69, modifiers: 10 }
  await Promise.all(
    [first, ...[...text].map((c) => ({ key: c, text: c }))].flatMap((event) => [
      cdp.send('Input.dispatchKeyEvent', {
        type: 'text' in event ? 'keyDown' : 'rawKeyDown',
        ...event,
      }),
      cdp.send('Input.dispatchKeyEvent', { ...event, type: 'keyUp', text: undefined }),
    ]),
  )
  await cdp.detach()
}

for (const rate of [1, 4])
  test(`no letter typed right after Enter is lost at ${rate}x`, async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium' && rate > 1, 'Only Chromium can slow its processor down')
    if (rate > 1)
      await (
        await page.context().newCDPSession(page)
      ).send('Emulation.setCPUThrottlingRate', { rate })
    await page.goto('/app?new=1')
    await expect(name(page)).toBeFocused()
    await page.keyboard.type('Quick')
    await burst(page, 'Enter', 'first words')
    await expect(title(page)).toHaveValue('Quick')
    await expect(body(page)).toHaveText('first words')

    // Into the source and back, the same words go on.
    await burst(page, 'Source', 'seen ')
    await expect(source(page)).toHaveValue(/seen /)
    await write(page, 'Kept as it is.\n\n<!-- A comment -->\n')
    await saved(page)
    await page.reload()
    await expect(source(page)).toHaveValue(/A comment/)
    await source(page).focus()
    await page.keyboard.press('Control+Shift+e')
    await button(page, 'Switch to blocks').click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(body(page)).toBeFocused()

    await page.keyboard.press('Control+Shift+m')
    await expect(name(page)).toBeFocused()
    await page.getByLabel('File format').selectOption('.tex')
    await name(page).fill('Waves')
    await burst(page, 'Enter', 'first words')
    await expect(source(page)).toHaveValue(/first words/)
    await expect(source(page)).toHaveValue(/\\title\{Waves\}/)

    // A name typed on the page itself replaces the one it was given.
    await page.keyboard.press('Control+Shift+m')
    await expect(name(page)).toBeFocused()
    await burst(page, 'Enter', 'Blue cup')
    await expect(title(page)).toHaveValue('Blue cup')
  })

test('letters typed right after Enter go on where a template ends, also in a table', async ({
  page,
}) => {
  await start(page)
  await page.keyboard.press('Control+Shift+m')
  await page.locator('#template').selectOption('new')
  await page.getByLabel('Template name').fill('Shelf')
  await page
    .getByLabel('Template content')
    .fill('Books to read.\n\n| Book | Author |\n| --- | --- |\n| Kitchen |  |')
  await button(page, 'Save template').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.keyboard.press('Control+Shift+m')
  await page.locator('#template').selectOption({ label: 'Shelf' })
  await name(page).fill('Winter shelf')
  await burst(page, 'Enter', 'Yoshimoto')
  await expect(title(page)).toHaveValue('Winter shelf')
  await expect(body(page)).toBeFocused()
  await expect(body(page).locator('table')).toHaveCount(1)
  await expect(body(page)).toContainText('Yoshimoto')
  await page.keyboard.press('Control+z')
  await expect(body(page)).not.toContainText('Yoshimoto')
  await expect(body(page).locator('table').getByText('Kitchen')).toBeVisible()
})

test('a first visit that is called off leaves an empty notebook, without the examples', async ({
  page,
}) => {
  await page.goto('/app?new=1')
  await expect(name(page)).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const empty = page.locator('.empty-work')
  const add = empty.getByRole('button', { name: 'New note', exact: true })
  await expect(empty.getByRole('heading')).toHaveText('No notes yet')
  await expect(empty).toContainText('saved in this browser, on this device.')
  await expect(empty).not.toContainText('trash')

  // The keyboard goes straight on from here, as often as it likes.
  await expect(add).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(name(page)).toBeFocused()
  await expect(name(page)).toHaveValue('')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(add).toBeFocused()

  // A dialog opened from here keeps the focus, and gives it back.
  await empty.getByRole('button', { name: 'Your vaults', exact: true }).press('Enter')
  await expect(dialog(page, 'Your vaults')).toBeVisible()
  await expect(add).not.toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(empty.getByRole('button', { name: 'Your vaults', exact: true })).toBeFocused()

  await page.reload()
  await expect(empty.getByRole('heading')).toHaveText('No notes yet')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(await paths(page)).toEqual([])
})

test('an emptied notebook says what the trash still has', async ({ page }) => {
  await page.goto('/app?new=1')
  await name(page).fill('Only one')
  await name(page).press('Enter')
  await expect(body(page)).toBeFocused()
  await button(page, 'Note options').click()
  await button(page, 'Move to trash').click()
  const empty = page.locator('.empty-work')
  await expect(empty.getByRole('heading')).toHaveText('No notes here')
  await expect(empty).toContainText('You can restore 1 note from the trash.')
  await expect(empty.getByRole('button', { name: 'New note', exact: true })).toBeFocused()
})

test('a template link on a first visit makes that one note', async ({ page }) => {
  await page.goto('/app?new=1&template=daily-journal')
  await expect(page.locator('#template')).toHaveValue('daily-journal')
  await name(page).fill('Monday')
  await button(page, 'Create note').click()
  await expect(title(page)).toHaveValue('Monday')
  await saved(page)
  await expect.poll(() => paths(page)).toEqual(['Monday.md'])
})

test('the smallest phone reads the whole place a note goes, and one way to pick a template', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await page.goto('/app?new=1')
  await expect(name(page)).toBeFocused()
  const folder = page.locator('#folder')
  await expect(folder.locator('option:checked')).toHaveText('Personal')
  // A list never reports text that it cuts off, so its words are measured apart.
  expect(
    await folder.evaluate((select: HTMLSelectElement) => {
      const style = getComputedStyle(select)
      const pen = document.createElement('canvas').getContext('2d')!
      pen.font = style.font
      return (
        select.clientWidth -
        parseFloat(style.paddingLeft) -
        parseFloat(style.paddingRight) -
        pen.measureText(select.selectedOptions[0].text).width
      )
    }),
  ).toBeGreaterThan(0)
  await expect(page.locator('#template')).toBeVisible()
  await expect(button(page, 'Create template')).toBeHidden()
  await expect(button(page, 'Browse templates')).toBeHidden()
  await page.locator('#template').selectOption('new')
  await expect(page.getByLabel('Template name')).toBeFocused()
})

test('a visit that is called off leaves no note behind, not even after a reload', async ({
  page,
}) => {
  await start(page)
  await saved(page)
  const before = await paths(page)
  await page.goto('/app?new=1')
  await expect(name(page)).toBeFocused()
  await page.keyboard.type('Never mind')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(title(page)).toHaveValue('Kyoto in spring')
  await expect(page.locator('.document-scroll')).toBeFocused()
  await saved(page)
  await page.reload()
  await expect(body(page)).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(await paths(page)).toEqual(before)
})

test('a blank page can be named on the page, and a taken name never replaces its note', async ({
  page,
}) => {
  await start(page)
  await saved(page)
  const ideas = (await files(page)).find((n) => n.path === 'Ideas.md')!.text
  await page.keyboard.press('Control+Shift+m')
  await expect(page.locator('#template')).toHaveValue('')
  await page.keyboard.press('Enter')
  await expect(title(page)).toBeFocused()
  await expect(title(page)).toHaveValue('Untitled')
  await page.keyboard.type('Blue cup')
  await page.keyboard.press('Enter')
  await expect(body(page)).toBeFocused()
  await page.keyboard.type('On the table.')
  await expect(title(page)).toHaveValue('Blue cup')

  await page.keyboard.press('Control+Shift+m')
  await name(page).fill('Ideas')
  await name(page).press('Enter')
  await expect(title(page)).toHaveValue('Ideas 2')
  await saved(page)
  // The word Saved may still stand there from the first time.
  await expect.poll(() => paths(page)).toContain('Ideas 2.md')
  const now = await files(page)
  expect(now.find((n) => n.path === 'Ideas.md')!.text).toBe(ideas)
  expect(now.find((n) => n.path === 'Ideas 2.md')!.text).toBe('')
  expect(now.find((n) => n.path === 'Blue cup.md')!.text).toContain('On the table.')
  expect(now.some((n) => n.path === 'Untitled.md')).toBe(false)
})

test('templates wait behind one button that stays where it was pressed', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await start(page)
  await body(page).getByText('getting lost').click()
  await page.keyboard.press('Control+Shift+m')
  const toggle = button(page, 'Browse templates')
  const strip = page.getByRole('group', { name: 'Starter templates' })
  await expect(strip).toBeHidden()
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await settled(page)
  const spot = await toggle.boundingBox()
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-expanded', 'true')
  await strip.getByRole('button', { name: 'Recipe', exact: true }).click()
  await expect(page.locator('#template')).toHaveValue('recipe-book')
  await expect(page.getByLabel('Servings', { exact: true })).toBeVisible()
  expect(await toggle.boundingBox()).toEqual(spot)

  // One dialog takes over from another, and the last one gives the caret back.
  await button(page, 'Manage templates').click()
  await expect(dialog(page, 'Templates')).toBeFocused()
  await button(page, 'New template').click()
  await expect(page.getByLabel('Template name')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(body(page)).toBeFocused()
})

test('a LaTeX article still starts from the same dialog', async ({ page }) => {
  await start(page)
  await page.keyboard.press('Control+Shift+m')
  await name(page).fill('Waves')
  await page.getByLabel('File format').selectOption('.tex')
  await button(page, 'Browse templates').click()
  await expect(page.getByRole('group', { name: 'Starter templates' })).toHaveCount(0)
  await expect(button(page, 'Manage templates')).toBeVisible()
  await name(page).press('Enter')
  await expect(source(page)).toBeFocused()
  await expect(source(page)).toHaveValue(/\\title\{Waves\}/)
})

test('nothing on the page moves by itself, and the first paragraph keeps its size', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await start(page)
  await expect(page.locator('.note-cover img')).toBeVisible()
  expect(
    await page.evaluate(
      () =>
        document.getAnimations().filter((a) => {
          const effect = a.effect as KeyframeEffect
          return (
            effect.getTiming().iterations === Infinity && effect.target?.closest('.document-scroll')
          )
        }).length,
    ),
  ).toBe(0)
  await newNote(page, 'Rhythm')
  await expect(body(page)).toBeFocused()
  await page.keyboard.type('One')
  const first = body(page).locator('p').first()
  const size = () => first.evaluate((p) => getComputedStyle(p).fontSize)
  const alone = await size()
  await page.keyboard.press('Enter')
  await page.keyboard.type('Two')
  await expect(body(page).locator('p').nth(1)).toHaveText('Two')
  expect(await size()).toBe(alone)
})

test('the note options come back for the keyboard while somebody writes', async ({ page }) => {
  await start(page)
  await newNote(page, 'Tab')
  await expect(body(page)).toBeFocused()
  await page.keyboard.type('Some words')
  const line = page.locator('.byline')
  await expect(line).toHaveCSS('opacity', '0')
  await button(page, 'Note options').focus()
  await expect(line).toHaveCSS('opacity', '1')
})

// The last is a desktop window at twice its size.
for (const [width, height] of [
  [320, 640],
  [375, 812],
  [390, 844],
  [680, 428],
])
  test(`title, details and dialog fit a page ${width} wide`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await start(page)
    await expect
      .poll(() =>
        title(page).evaluate((t) => t.clientHeight / parseFloat(getComputedStyle(t).fontSize)),
      )
      .toBeLessThan(2)
    const options = (await button(page, 'Note options').boundingBox())!
    expect(Math.min(options.width, options.height)).toBeGreaterThanOrEqual(36)
    expect(options.x + options.width).toBeLessThanOrEqual(width)
    const wide = (selector: string) =>
      page.locator(selector).evaluate((e) => e.scrollWidth - e.clientWidth)
    expect(await wide('.document-scroll')).toBe(0)
    expect(await wide('.byline > span:first-child')).toBe(0)
    await page.keyboard.press('Control+Shift+m')
    if (width > 360) await button(page, 'Browse templates').click()
    expect(await wide('dialog.compose-note')).toBe(0)
    const sheet = (await page.locator('dialog.compose-note').boundingBox())!
    expect(sheet.x).toBeGreaterThanOrEqual(0)
    expect(sheet.y + sheet.height).toBeLessThanOrEqual(height)
  })
