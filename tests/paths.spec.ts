import { test, expect } from '@playwright/test'
import { start, button, newNote, source, title, saved, body } from './helpers'
test('follow the original sentence, move through a backlink and review the exact AI scope', async ({
  page,
}) => {
  const sent: string[] = []
  page.on('request', (req) => {
    if (req.method() !== 'GET') sent.push(req.method())
  })
  await start(page)
  await page.keyboard.press('Control+g')
  await button(page, 'Paths').click()
  await page.keyboard.press('/')
  const find = page.getByLabel('Find in graph')
  await find.fill('evening')
  await expect(page.getByRole('option')).toHaveCount(1)
  await find.press('Enter')
  const excerpt = page.locator('.trail-caption blockquote')
  await expect(excerpt).toHaveText('“Walk slowly and gather a few frames for Travel photography.”')
  await expect(page.locator('.trail-stop')).toHaveCount(3)
  expect(
    await page
      .locator('.trail-stop')
      .evaluateAll((nodes) => nodes.reduce((n, node) => n + node.getAnimations().length, 0)),
  ).toBe(0)
  await page.keyboard.press('ArrowRight')
  await expect(excerpt).toHaveText('“Bring the pocket notebook from Travel photography.”')
  await button(page, 'Previous link').click()
  await expect(excerpt).toContainText('Walk slowly')
  await button(page, 'Connect with AI').click()
  await expect(page.getByLabel('AI instructions')).toHaveValue(/connecting these pages/)
  await expect(button(page, 'Remove Evening walk')).toBeVisible()
  await button(page, 'Remove Travel photography').click()
  await expect(button(page, 'Remove Travel photography')).toHaveCount(0)
  expect(sent).toEqual([])
})
test('on a phone link two isolated notes with explicit confirmation and persist a new direct path', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 720 })
  await start(page)
  await newNote(page, 'River crossing')
  await body(page).click()
  await page.keyboard.insertText('First walk of the day.')
  await page.keyboard.press('Control+g')
  await button(page, 'Paths').click()
  await button(page, 'Trace to Evening walk').click()
  await expect(page.getByText('No path yet')).toBeVisible()
  await button(page, 'Link these notes').click()
  await expect(page.locator('.trail-confirm code')).toContainText('Evening walk')
  await button(page, 'Cancel link').click()
  await expect(page.getByText('No path yet')).toBeVisible()
  await button(page, 'Link these notes').click()
  await button(page, 'Add link').click()
  await expect(page.getByText('Directly linked')).toBeVisible()
  await page.locator('.trail-stop').first().click()
  await expect(title(page)).toHaveValue('River crossing')
  await saved(page)
  await page.reload()
  await expect(body(page)).toBeVisible()
  await page.keyboard.press('Control+Shift+e')
  await expect(source(page)).toHaveValue(/^First walk of the day\.\s+\[\[.*Evening walk\]\]/)
})
test('graph search includes folders and tag prefixes, keyboard focus follows the selected result', async ({
  page,
}) => {
  await page.goto('/app?panel=graph')
  const find = page.getByLabel('Find in graph')
  await find.fill('#tra')
  await expect(page.getByRole('option')).toHaveCount(3)
  await find.press('ArrowDown')
  await expect(page.getByRole('option').nth(1)).toHaveAttribute('aria-selected', 'true')
  await find.fill('travel/packing')
  await expect(page.getByRole('option')).toHaveCount(1)
  await find.press('Enter')
  await expect(title(page)).toHaveValue('Packing list')
})
test('the graph opens with the keyboard on its heading and keeps its own keys', async ({
  page,
}) => {
  await start(page)
  await body(page).click()
  await page.keyboard.press('Control+g')
  await expect(page.getByRole('heading', { name: 'Graph', level: 1 })).toBeFocused()
  await page.keyboard.press('/')
  await page.keyboard.type('camera')
  await expect(page.getByLabel('Find in graph')).toBeFocused()
  await expect(page.getByLabel('Find in graph')).toHaveValue('camera')
})

test('a graph with notes never says it is empty while it opens', async ({ page }) => {
  await start(page)
  await page.evaluate(() => {
    new MutationObserver(() => {
      if (document.querySelector('.graph-empty')) document.title = 'flashed'
    }).observe(document.body, { subtree: true, childList: true })
  })
  await page.keyboard.press('Control+g')
  await expect(page.locator('.map-dot').first()).toBeVisible()
  await expect(page).not.toHaveTitle('flashed')
})
