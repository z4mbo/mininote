import { test, expect, type Page } from '@playwright/test'
import { start, button, body, source, saved } from './helpers'

async function select(page: Page) {
  await start(page)
  await body(page).evaluate((el) => {
    const text = el.querySelector('p')!.firstChild!
    const range = document.createRange()
    el.focus()
    range.setStart(text, 0)
    range.setEnd(text, 17)
    const sel = window.getSelection()!
    sel.removeAllRanges()
    sel.addRange(range)
  })
  await expect(button(page, 'Bold')).toBeVisible()
}
const options = (p: Page) => p.getByRole('menu', { name: 'AI actions' })
test('show active marks and keep a phrase selected while changing formatting', async ({ page }) => {
  await select(page)
  await button(page, 'Bold').click()
  await expect(button(page, 'Bold')).toHaveAttribute('aria-pressed', 'true')
  await button(page, 'Italic').click()
  await expect(button(page, 'Italic')).toHaveAttribute('aria-pressed', 'true')
  await expect(body(page).locator('strong em,em strong').first()).toHaveText('The city is quiet')
  await button(page, 'Italic').click()
  await expect(button(page, 'Italic')).toHaveAttribute('aria-pressed', 'false')
  await saved(page)
  await page.keyboard.press('Control+Shift+e')
  await expect(source(page)).toHaveValue(/^\*\*The city is quiet\*\*est/)
})
test('keyboard AI actions apply only to the selection, remain a draft, and open without a request', async ({
  page,
}) => {
  const writes: string[] = []
  page.on('request', (req) => {
    if (req.method() !== 'GET') writes.push(req.method())
  })
  await select(page)
  await page.keyboard.press('Alt+ArrowDown')
  await expect(options(page)).toBeVisible()
  await expect(page.getByRole('menuitem', { name: 'Fix grammar' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(options(page)).not.toBeVisible()
  await expect(body(page)).toBeFocused()
  expect(await page.evaluate(() => getSelection()?.toString())).toBe('The city is quiet')
  await page.keyboard.press('Alt+ArrowDown')
  await expect(page.getByRole('menuitem', { name: 'Fix grammar' })).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await expect(page.getByRole('menuitem', { name: 'Create a note' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByLabel('AI context')).toHaveValue('selection')
  await expect(page.getByLabel('AI instructions')).toHaveAttribute(
    'placeholder',
    /Make a note from this selection/,
  )
  await expect(page.getByText('Selection · 17 characters', { exact: true })).toBeVisible()
  await expect(options(page)).not.toBeVisible()
  await expect(page.locator('.format-menu')).not.toBeVisible()
  expect(writes).toEqual([])
})
test('a narrow screen supports both the direct Ask AI button and action picker', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 590 })
  await select(page)
  await expect(page.locator('.format-bar')).toBeInViewport({ ratio: 0.99 })
  await button(page, 'AI actions for selection').click()
  await expect(options(page)).toBeInViewport({ ratio: 0.99 })
  await button(page, 'Back to formatting').click()
  await expect(options(page)).toHaveCount(0)
  await button(page, 'Ask AI about selection').click()
  await expect(page.getByLabel('AI context')).toHaveValue('selection')
  await expect(page.getByText('Selection · 17 characters', { exact: true })).toBeVisible()
})
