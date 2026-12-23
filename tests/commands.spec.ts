import { test, expect, type Page } from '@playwright/test'
import { button, source, start, title } from './helpers'

async function palette(page: Page) {
  await page.keyboard.press('Control+p')
  const input = page.getByRole('combobox', { name: 'Search commands' })
  await expect(input).toBeFocused()
  return input
}
async function run(page: Page, query: string) {
  const input = await palette(page)
  await input.fill(query)
  await input.press('Enter')
}
test('search and commands keep focus, preserve the note query and change views', async ({
  page,
}) => {
  await start(page)
  await page.keyboard.press('Control+k')
  const search = page.getByLabel('Search notes')
  await search.fill('camera')
  await button(page, 'Commands').click()
  const commands = page.getByLabel('Search commands')
  await expect(commands).toBeFocused()
  await commands.press('Backspace')
  await expect(search).toHaveValue('camera')
  await search.fill('>graph')
  await expect(commands).toHaveValue('graph')
  await expect(page.getByRole('option', { selected: true })).toContainText('Open graph')
  await commands.press('ArrowDown')
  await expect(page.getByRole('option', { selected: true })).toContainText('Related notes')
  await commands.press('ArrowUp')
  await commands.press('Enter')
  await expect(page.locator('.graph-canvas')).toBeVisible()
  await run(page, 'close graph')
  await expect(title(page)).toBeVisible()
  await run(page, 'backup')
  await expect(page.getByRole('dialog', { name: 'Import & backup' })).toBeVisible()
  await expect(page.getByText('Export vault as ZIP')).toBeVisible()
})
test('opens AI tools for review, keeps the selected passage and does not send anything', async ({
  page,
}) => {
  const posts: string[] = []
  await start(page)
  page.on('request', (req) => {
    if (req.method() === 'POST') posts.push(req.url())
  })
  await page.keyboard.press('Control+Shift+e')
  await source(page).focus()
  await source(page).evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(0, 45))
  const original = await source(page).inputValue()
  await run(page, 'fix grammar')
  await expect(page.locator('.ai-welcome h3')).toHaveText('Fix grammar')
  await expect(page.getByLabel('AI context')).toHaveValue('selection')
  await run(page, 'find keywords')
  await expect(button(page, 'Find keywords')).toBeVisible()
  await page.getByLabel('AI context').selectOption('note')
  await button(page, 'Find keywords').click()
  await expect(page.locator('.term')).toHaveCount(4)
  expect(await source(page).inputValue()).toBe(original)
  expect(posts).toEqual([])
})
test('template shortcuts still ask where to put the new file', async ({ page }) => {
  await start(page)
  await run(page, 'new recipe')
  await expect(page.locator('#template')).toHaveValue('recipe-book')
  await expect(page.getByLabel('Servings', { exact: true })).toBeVisible()
  await expect(page.getByLabel('Time needed', { exact: true })).toBeVisible()
  await expect(page.locator('#folder')).toBeEnabled()
  await page.keyboard.press('Escape')
  await run(page, 'new latex')
  await expect(page.getByLabel('File format')).toHaveValue('.tex')
  await expect(page.locator('#folder')).toBeEnabled()
})
test('narrow palette, wrapped navigation and unmatched commands offer text search', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 600 })
  await start(page)
  const input = await palette(page)
  await input.press('ArrowUp')
  await expect(page.getByRole('option', { selected: true })).toBeInViewport()
  await input.fill('blue morning clouds')
  await expect(page.getByRole('option', { selected: true })).toContainText(
    'Find “blue morning clouds” in notes',
  )
  await input.press('Enter')
  await expect(page.getByLabel('Search notes')).toHaveValue('blue morning clouds')
  await page.keyboard.press('Control+p')
  await expect(input).toBeFocused()
  await page.keyboard.press('Control+k')
  await expect(page.getByLabel('Search notes')).toHaveValue('blue morning clouds')
})
test('New note leads, arrows cross the headings and a resting mouse stays out of the way', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1290, height: 800 })
  await start(page)
  // The first move of all reports no distance, so the mouse is on the page beforehand.
  await page.mouse.move(10, 400)
  const input = await palette(page)
  const chosen = page.getByRole('option', { selected: true })
  await expect(chosen).toContainText('New note')
  await expect(page.locator('.command-effect')).toContainText('Continue')
  await page.getByRole('option', { name: /^Find a note/ }).hover()
  await expect(chosen).toContainText('Find a note')
  // The list scrolls beneath the pointer here. Only the keys may move the selection.
  for (let i = 2; i < 20; i++) {
    await input.press('ArrowDown')
    await expect(input).toHaveAttribute('aria-activedescendant', 'result-' + i)
    await expect(chosen).toHaveAttribute('id', 'result-' + i)
    await expect(chosen).toBeInViewport({ ratio: 0.9 })
  }
  await input.fill('fix grammar')
  await expect(chosen).toHaveAttribute('id', 'result-0')
  await expect(page.getByRole('group', { name: 'Related' })).toBeVisible()
  await input.fill('')
  await expect(chosen).toContainText('New note')
  await input.press('Enter')
  await expect(page.getByLabel('New note title')).toBeVisible()
})
test('a phone lists commands with their descriptions and opens one by touch', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 664 })
  await start(page)
  await palette(page)
  await expect(page.getByText('Pick a folder and a template', { exact: false })).toBeVisible()
  const list = page.locator('.command-list')
  expect(await list.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true)
  await page.getByRole('option', { name: /^Keyboard shortcuts/ }).click()
  await expect(page.getByRole('dialog', { name: 'Keyboard shortcuts' })).toBeVisible()
})
