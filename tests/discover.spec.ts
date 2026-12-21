import { test, expect, type Page } from '@playwright/test'
import { body, button, newNote, saved, source, start, title, write } from './helpers'

async function compare(page: Page) {
  await page.keyboard.press('Control+Shift+g')
  await expect(page.locator('.related-spread')).toBeVisible()
}

test('discovery from the graph compares passages locally, supports undo and saves the chosen link', async ({
  page,
}) => {
  const external: string[] = []
  page.on('request', (req) => {
    if (
      req.url().startsWith('http') &&
      (req.method() !== 'GET' || new URL(req.url()).hostname !== '127.0.0.1')
    )
      external.push(req.url())
  })
  await start(page)
  await page.keyboard.press('Control+g')
  await button(page, 'Find connections').click()
  const modal = page.getByRole('dialog', { name: 'Find connections' })
  await expect(modal.locator('mark')).toHaveText(['pocket notebook', 'pocket notebook'])
  await button(page, 'Link notes').click()
  await expect(modal.locator('code')).toHaveText('[[Journal/Evening walk]]')
  await button(page, 'Apply link').click()
  await expect(modal).toContainText('Notes linked')
  await button(page, 'Undo').click()
  await button(page, 'Link notes').click()
  await page.getByLabel('Link placement').selectOption('inline')
  await expect(modal.locator('code')).toHaveText('[[Journal/Evening walk|pocket notebook]]')
  await button(page, 'Apply link').click()
  await button(page, 'Done').click()
  await expect(page.locator('.graph-view')).toBeVisible()
  await button(page, 'Back to notes').click()
  await saved(page)
  await page.reload()
  const link = body(page).getByRole('link', { name: 'pocket notebook', exact: true })
  await expect(link).toHaveCount(1)
  await link.click()
  await expect(title(page)).toHaveValue('Evening walk')
  expect(external).toEqual([])
})

test('AI is staged with both real pages, keeping requests under user control', async ({ page }) => {
  const sends: string[] = []
  page.on('request', (r) => {
    if (r.method() === 'POST') sends.push(r.url())
  })
  await start(page)
  await page.keyboard.press('Control+j')
  await page.getByText('Find connections', { exact: true }).click()
  await button(page, 'Find related notes in this vault').click()
  await button(page, 'Ask about both').click()
  await expect(button(page, 'Remove Evening walk')).toBeVisible()
  await page.locator('.context-preview summary').click()
  const attached = page.locator('.context-preview pre')
  await expect(attached).toContainText('The city is quietest')
  await expect(attached).toContainText('Pick one observation')
  await button(page, 'Remove Evening walk').click()
  await expect(attached).not.toContainText('Pick one observation')
  expect(sends).toEqual([])
})

test('select a mention in another note, check the exact file and change only that file', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await start(page)
  await newNote(page, 'Snow map')
  await write(page, 'We saw a snow petrel on the ice.')
  await newNote(page, 'Violet')
  await write(page, 'A Snow petrel in the distance.')
  await newNote(page, 'Snow petrel')
  await write(page, 'Sketchbook')
  await compare(page)
  const next = button(page, 'Next connection')
  await expect(next).toBeVisible()
  const matches = page.locator('.related-leaf')
  await expect(matches.last()).toContainText('Snow map')
  await page.keyboard.press('ArrowRight')
  await expect(matches.last()).toContainText('Violet')
  await button(page, 'Link notes').click()
  await expect(page.locator('.related-proposal')).toContainText('Violet.md')
  await expect(page.locator('.related-confirm code')).toHaveText('[[Snow petrel]]')
  await button(page, 'Apply link').click()
  await button(page, 'Done').click()
  await expect(source(page)).toHaveValue('Sketchbook')
  await compare(page)
  await expect(matches.last()).toContainText('Snow map')
  await expect(next).toHaveCount(0)
  await expect(page.locator('.discovery')).toBeInViewport()
  await page.keyboard.press('Escape')
  await page.keyboard.press('Control+k')
  await page.getByLabel('Search notes').fill('Violet')
  await page.keyboard.press('Enter')
  await expect(title(page)).toHaveValue('Violet')
  await expect(body(page).getByRole('link', { name: 'Snow petrel' })).toBeVisible()
})

test('a concurrent edit prevents an outdated proposal from being applied', async ({
  page,
  context,
}) => {
  await start(page)
  await compare(page)
  await button(page, 'Link notes').click()
  await expect(button(page, 'Apply link')).toBeEnabled()
  const other = await context.newPage()
  await start(other)
  await write(other, 'This page was rewritten.')
  await saved(other)
  await page.bringToFront()
  await expect(button(page, 'Apply link')).toHaveCount(0)
  await button(page, 'Refresh matches').click()
  await expect(page.locator('.related-empty')).toContainText('No new matches yet')
  await button(page, 'Find keywords').click()
  await expect(button(page, 'Find keywords')).toBeVisible()
  await expect(body(page)).toContainText('This page was rewritten.')
})
