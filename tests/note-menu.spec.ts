import { test, expect, type Page } from '@playwright/test'
import { button, newNote, start, title } from './helpers'

const menu = (page: Page) => page.locator('.note-menu')
const options = (page: Page) => button(page, 'Note options')
const sheet = (page: Page) => page.locator('.document-scroll')
const scrolled = (page: Page) => sheet(page).evaluate((e) => e.scrollTop)

// The least room between the menu and the edges of the screen and of its page.
async function room(page: Page) {
  return menu(page).evaluate((e) => {
    const box = e.getBoundingClientRect()
    const pane = e.closest('.document-scroll')!.getBoundingClientRect()
    return Math.min(
      box.top,
      innerHeight - box.bottom,
      box.left - Math.max(0, pane.left),
      Math.min(innerWidth, pane.right) - box.right,
    )
  })
}
const fits = (page: Page) => expect.poll(() => room(page)).toBeGreaterThanOrEqual(11.5)

for (const [width, height] of [
  [320, 568],
  [812, 375],
  [390, 844],
  [1360, 855],
])
  test(`the whole note menu is on a ${width} by ${height} screen`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await start(page)
    await options(page).scrollIntoViewIfNeeded()
    const before = await scrolled(page)
    await options(page).click()
    await fits(page)
    await expect(button(page, 'Move to trash')).toBeInViewport({ ratio: 1 })
    expect(await menu(page).evaluate((e) => e.scrollHeight - e.clientHeight)).toBe(0)
    // It arrives a little smaller than it is.
    await menu(page).evaluate((e) => Promise.all(e.getAnimations().map((a) => a.finished)))
    for (const row of await menu(page).locator('.menu-manage button').all())
      expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(40)
    // Opening it moves neither the page nor the keyboard.
    expect(await scrolled(page)).toBe(before)
    await expect(options(page)).toBeFocused()
  })

test('an open note menu follows the screen as it turns, and Escape returns to its button', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await start(page)
  await options(page).click()
  for (const [width, height] of [
    [812, 375],
    [320, 568],
    [568, 320],
  ]) {
    await page.setViewportSize({ width, height })
    await fits(page)
    await expect(options(page)).toBeFocused()
  }
  await button(page, 'Settings').focus()
  await page.setViewportSize({ width: 320, height: 568 })
  await fits(page)
  await expect(button(page, 'Settings')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(menu(page)).toHaveCount(0)
  await expect(options(page)).toBeFocused()
})

test('on a very short screen the keyboard reaches the last row inside the menu', async ({
  page,
}) => {
  await page.setViewportSize({ width: 480, height: 240 })
  await start(page)
  await options(page).focus()
  await page.keyboard.press('Enter')
  await fits(page)
  expect(await menu(page).evaluate((e) => e.scrollHeight - e.clientHeight)).toBeGreaterThan(20)
  const before = await scrolled(page)
  await page.keyboard.press('Tab')
  await expect(menu(page).locator('button').first()).toBeFocused()
  await page.keyboard.press('ArrowUp')
  await expect(button(page, 'Move to trash')).toBeFocused()
  await expect(button(page, 'Move to trash')).toBeInViewport({ ratio: 1 })
  expect(await menu(page).evaluate((e) => e.scrollTop)).toBeGreaterThan(0)
  await fits(page)
  expect(await scrolled(page)).toBe(before)
  await page.keyboard.press('Escape')
  await expect(options(page)).toBeFocused()
  expect(await scrolled(page)).toBe(before)
})

test('the note menu stays whole while the page scrolls beneath it', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 640 })
  await start(page)
  await options(page).click()
  for (const top of [120, 500, 60, 0]) {
    await sheet(page).evaluate((e, top) => e.scrollTo(0, top), top)
    await fits(page)
  }
  await expect(options(page)).toHaveAttribute('aria-expanded', 'true')
})

test('a long title pushes the button down, not the menu off the screen', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await start(page)
  const name = 'Every small street between the river and the hills that we walked in the rain'
  await newNote(page, name)
  await options(page).focus()
  await page.keyboard.press('Enter')
  await fits(page)
  await button(page, 'Move to…').click()
  await page.keyboard.press('Escape')
  await expect(options(page)).toBeFocused()
  await expect(title(page)).toHaveValue(name)
})

test('beside other panes the note menu stays over its own page', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 800 })
  await start(page)
  await button(page, 'Notes').click()
  await button(page, 'Assistant').click()
  await expect(page.locator('.assistant')).toBeVisible()
  await options(page).click()
  await fits(page)
  // The page narrows between its two neighbours while the menu is open.
  await page.setViewportSize({ width: 1280, height: 420 })
  await fits(page)
  await page.keyboard.press('Escape')
  await button(page, 'Notes').click()
  await options(page).click()
  await button(page, 'Outline and backlinks').click()
  await expect(page.locator('aside.outline')).toBeVisible()
  await options(page).click()
  await page.setViewportSize({ width: 1060, height: 420 })
  await fits(page)
  await page.keyboard.press('Escape')
  await expect(options(page)).toBeFocused()
})

test('the page and the bloom lie still under a pointer on a corner', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await start(page)
  const paper = page.locator('.work-area')
  const bloom = page.locator('.corner-ai .ink-symbol')
  const rest = await bloom.evaluate((e) => getComputedStyle(e).transform)
  for (const name of ['Notes', 'Assistant']) {
    await button(page, name).hover()
    // The label comes last, so anything else that answers has begun by now.
    await expect(button(page, name).locator('.corner-hint')).toHaveCSS('opacity', '1')
    await expect(paper).toHaveCSS('translate', 'none')
    await expect(paper).toHaveCSS('border-radius', '0px')
    await expect(bloom).toHaveCSS('transform', rest)
  }
})
