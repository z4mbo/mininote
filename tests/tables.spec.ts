import { test, expect, type Page } from '@playwright/test'
import { start, body, saved, source, button, newNote, write } from './helpers'

const table = (p: Page) => body(p).locator('table')
const options = (p: Page) => p.getByRole('dialog', { name: 'Table options' })
const tools = (p: Page) => p.getByLabel('Table controls', { exact: true })
async function makeTable(p: Page) {
  await start(p)
  await newNote(p, 'Reading shelf')
  await body(p).focus()
  await p.keyboard.type('/table')
  await p.keyboard.press('Enter')
  await expect(table(p).getByRole('row')).toHaveCount(3)
  for (const value of ['Book', 'Author', 'Year', 'Kitchen', 'Banana Yoshimoto']) {
    await p.keyboard.type(value)
    await p.keyboard.press('Tab')
  }
  await p.keyboard.type('1988')
  await expect(button(p, 'Table options, cell C2')).toBeVisible()
}

test('align one column, insert columns, and persist Markdown alignment across an editor restart', async ({
  page,
}) => {
  await makeTable(page)
  await page.keyboard.press('Alt+ArrowDown')
  await expect(options(page)).toBeVisible()
  await expect(button(page, 'Align column left')).toBeFocused()
  await button(page, 'Align column right').click()
  await expect(options(page)).toHaveCount(0)
  await expect(table(page).getByText('1988')).toHaveCSS('text-align', 'right')
  await expect(body(page)).toBeFocused()
  for (const locator of [table(page).locator('th').last(), table(page).locator('td').nth(2)]) {
    await expect(locator).toHaveCSS('text-align', 'right')
  }
  await button(page, 'Add column to the right').click()
  await expect(table(page).locator('th')).toHaveCount(4)
  await button(page, 'Add row below').click()
  await expect(table(page).getByRole('row')).toHaveCount(4)
  await saved(page)
  await page.reload()
  await expect(table(page).locator('th')).toHaveCount(4)
  await expect(table(page).locator('th').nth(2)).toHaveCSS('text-align', 'right')
  await expect(table(page).locator('td').nth(1)).toHaveText('Banana Yoshimoto')
  await page.keyboard.press('Control+Shift+e')
  await expect(source(page)).toHaveValue(/-+:[ ]*\|/)
})
test('keeps new lines, escaped pipes and wiki aliases in a cell through save and reload', async ({
  page,
}) => {
  await makeTable(page)
  await page.keyboard.press('Tab')
  await page.keyboard.type('[[Travel Ph')
  await expect(page.getByRole('option').first()).toContainText('Travel photography')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Tab')
  await page.keyboard.type('A | B')
  await page.keyboard.press('Tab')
  await page.keyboard.type('One')
  await page.keyboard.press('Enter')
  await page.keyboard.type('Two')
  await saved(page)
  await page.reload()
  await expect(body(page)).toBeVisible()
  await expect(table(page).locator('td')).toHaveCount(6)
  await expect(table(page).locator('td').nth(4)).toHaveText('A | B')
  await expect(table(page).locator('td').nth(5)).toHaveText('One\nTwo', { useInnerText: true })
  await expect(table(page).getByRole('link')).toHaveAttribute(
    'data-note',
    'Travel/Travel photography',
  )
  await page.keyboard.press('Control+Shift+e')
  await expect(source(page)).toHaveValue(/Travel photography\\\|Travel photography\]\]/)
  await expect(source(page)).toHaveValue(/A \\\| B/)
  await expect(source(page)).toHaveValue(/One<br>Two/)
  await page.keyboard.press('Control+Shift+e')
  await expect(table(page)).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
})
test('table cleanup confirms the range, supports cancellation and allows Undo', async ({
  page,
}) => {
  await makeTable(page)
  await page.locator('.table-address').click()
  await button(page, 'Remove column C').click()
  await expect(options(page)).toContainText('Remove column C?')
  await button(page, 'Cancel').click()
  await page.keyboard.press('Escape')
  await expect(options(page)).toHaveCount(0)
  await expect(table(page)).toContainText('1988')
  await expect(body(page)).toBeFocused()
  await page.locator('.table-address').click()
  await button(page, 'Remove column C').click()
  await button(page, 'Remove').click()
  await expect(table(page).locator('th')).toHaveCount(2)
  await expect(table(page)).not.toContainText('1988')
  await page.keyboard.press('Control+z')
  await expect(table(page)).toContainText('1988')
  await page.locator('.table-address').click()
  await button(page, 'Remove table').click()
  await button(page, 'Remove').click()
  await expect(table(page)).toHaveCount(0)
  await page.keyboard.press('Control+z')
  await expect(table(page)).toContainText('Banana Yoshimoto')
})
test('a column takes the room its words need, and one long address keeps to its own', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await start(page)
  await newNote(page, 'Morning walk')
  await write(
    page,
    `| Stop | Time | Page |
| --- | ---: | --- |
| Philosopher’s | 07:10 | https://example.com/${'garden/'.repeat(20)} |`,
  )
  await page.keyboard.press('Control+Shift+e')
  const cells = table(page).locator('td')
  await expect(cells).toHaveCount(3)
  const lines = (n: number) =>
    cells
      .nth(n)
      .locator('p')
      .evaluate((p) => {
        const range = document.createRange()
        range.selectNodeContents(p)
        return new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size
      })
  expect(await lines(0)).toBe(1)
  expect(await lines(2)).toBeGreaterThan(1)
  const width = async (n: number) => (await cells.nth(n).boundingBox())!.width
  expect(await width(1)).toBeLessThan(await width(0))
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
})
test('wide tables scroll inside the note, the current cell follows Tab, and mobile actions stay visible', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 590 })
  await makeTable(page)
  const rail = tools(page)
  const bounds = await rail.boundingBox()
  const grid = await table(page).boundingBox()
  expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(grid!.y + 1)
  await button(page, 'Add column to the right').click()
  await button(page, 'Add column to the right').click()
  await button(page, 'Add column to the right').click()
  await expect(table(page).locator('th')).toHaveCount(6)
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  await expect(button(page, 'Table options, cell F2')).toBeVisible()
  await expect(table(page).locator('td').nth(5)).toBeInViewport({ ratio: 0.98 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  await page.locator('.table-address').click()
  await expect(options(page)).toBeInViewport({ ratio: 0.98 })
  await button(page, 'Add column to the left').click()
  await expect(table(page).locator('th')).toHaveCount(7)
})
