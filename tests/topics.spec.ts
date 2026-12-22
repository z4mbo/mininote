import { test, expect, type Page } from '@playwright/test'
import { start, body, button, title, source, saved, newNote, write } from './helpers'

async function scan(page: Page) {
  await page.keyboard.press('Control+j')
  await page.locator('.ai-actions').getByText('Find connections', { exact: true }).click()
  await button(page, 'Find keywords').click()
  await expect(page.locator('.term-list')).toBeVisible()
}

test('scan locally, rename a draft, link selected pages and follow a real backlink after reload', async ({
  page,
}) => {
  const writes: string[] = []
  page.on('request', (req) => {
    if (!req.url().startsWith('http')) return // an on-device worker
    if (req.method() !== 'GET' || new URL(req.url()).hostname !== '127.0.0.1')
      writes.push(req.method() + ' ' + req.url())
  })
  await start(page)
  await scan(page)
  await expect(page.locator('.term')).toHaveCount(4)
  await expect(page.locator('.connection-print .chosen')).toHaveCount(4)
  await page.getByLabel('Link Portra 400', { exact: true }).uncheck()
  await expect(page.locator('.connection-print .chosen')).toHaveCount(3)
  await page.locator('.term summary').filter({ hasText: 'Fushimi Inari' }).click()
  const draft = page.locator('.term details[open]')
  await draft.getByLabel('Connection title').fill('The shrine')
  await draft.getByLabel('Linked draft').fill('Make a first visit in the early morning.')
  await button(page, 'Link 3 notes').click()
  await expect(page.locator('.connected-list button')).toHaveCount(3)
  await expect(body(page).getByRole('link', { name: 'Fushimi Inari' })).toBeVisible()
  await expect(body(page).getByRole('link', { name: 'Portra 400' })).toHaveCount(0)
  await page.locator('.connected-list').getByText('Make a first visit', { exact: false }).click()
  await expect(title(page)).toHaveValue('The shrine')
  await expect(body(page)).toContainText('Make a first visit in the early morning.')
  await saved(page)
  await page.reload()
  await expect(title(page)).toHaveValue('The shrine')
  await body(page)
    .getByRole('link', { name: /Kyoto in spring/ })
    .click()
  await expect(title(page)).toHaveValue('Kyoto in spring')
  await page.keyboard.press('Control+Shift+e')
  await expect(source(page)).toHaveValue(/\[\[Connections\/The shrine\|Fushimi Inari\]\]/)
  expect(writes).toEqual([])
})

test('choose the correct file for duplicate titles and add a keyword from the same review', async ({
  page,
}) => {
  await start(page)
  for (const name of ['North', 'South']) {
    await page.keyboard.press('Control+Shift+m')
    await page.getByLabel('New note title').fill('Lagoon')
    await button(page, 'New folder').click()
    await page.locator('#folder').fill(name)
    await button(page, 'Create note').click()
    await expect(title(page)).toHaveValue('Lagoon')
    await write(page, 'An observation from ' + name + '.')
    await saved(page)
  }
  await newNote(page, 'Field observations')
  await write(page, 'Visit the **lagoon** to observe the tide.')
  await scan(page)
  const pick = page.getByLabel('Choose note for Lagoon')
  await expect(pick).toBeVisible()
  await expect(page.locator('.ai-apply .primary')).toBeDisabled()
  await pick.selectOption({ label: 'South/Lagoon.md' })
  await page.locator('.term summary').filter({ hasText: 'Lagoon' }).click()
  await expect(page.locator('.existing-term')).toContainText('An observation from South.')
  await button(page, 'Add a keyword').click()
  await page.getByLabel('Another keyword').fill('Tide')
  await page.getByLabel('Another keyword').press('Enter')
  await page.locator('.term textarea').last().fill('Observe the water at low tide.')
  await button(page, 'Link 2 notes').click()
  await expect(page.locator('.connected-list')).toContainText('An observation from South.')
  await button(page, 'Back to writing').click()
  if (!(await source(page).count())) await page.keyboard.press('Control+Shift+e')
  await expect(source(page)).toHaveValue(/\*\*\[\[South\/Lagoon\|lagoon\]\]\*\*/)
  await expect(source(page)).toHaveValue(/\[\[Connections\/Tide\|tide\]\]/)
})
