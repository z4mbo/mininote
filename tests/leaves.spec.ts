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
