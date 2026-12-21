import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate'
import { body, button, newNote, saved, start, title, write } from './helpers'
test.use({ serviceWorkers: 'allow' })
async function vaults(page: Page) {
  if (!(await page.locator('.vault-switch').isVisible()))
    await page.keyboard.press('Control+Backslash')
  await page.locator('.vault-switch').click()
  await expect(page.getByRole('dialog', { name: 'Your vaults' })).toBeVisible()
}
async function transfers(page: Page) {
  await vaults(page)
  await button(page, 'Import & backup').click()
  await expect(page.getByRole('dialog', { name: 'Import & backup' })).toBeVisible()
}
test('real worker ZIP export and restore keep two independent copies', async ({ page }) => {
  await start(page)
  await newNote(page, 'Packing list')
  await write(page, 'Maps and a notebook.')
  await saved(page)
  await transfers(page)
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: /Export vault as ZIP/ }).click()
  const file = await download
  expect(file.suggestedFilename()).toBe('Personal.zip')
  const bytes = await readFile(await file.path())
  const files = unzipSync(bytes)
  expect(strFromU8(files['Packing list.md'])).toBe('Maps and a notebook.')
  expect(files['.mininote/backup-v1.json']).toBeTruthy()
  await transfers(page)
  await page
    .getByLabel('Select backup ZIP')
    .setInputFiles({ name: 'Luggage.zip', buffer: bytes, mimeType: 'application/zip' })
  await expect(page.locator('dialog')).toHaveCount(0)
  await expect(title(page)).toHaveValue('Packing list')
  await page.reload()
  await expect(body(page)).toContainText('Maps and a notebook.')
  await write(page, 'Postcards')
  await saved(page)
  await vaults(page)
  await expect(page.locator('.vault-item[aria-current]')).toContainText('Luggage · restored')
  await page.locator('.vault-item').filter({ hasText: 'Personal' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(title(page)).toHaveValue('Packing list')
  await page.reload()
  await expect(body(page)).toContainText('Maps and a notebook.')
})
test('unsafe imports are rejected, then a linked local image opens offline', async ({
  page,
  context,
}) => {
  await start(page)
  await transfers(page)
  const upload = (entries: Record<string, Uint8Array>) =>
    page.getByLabel('Select backup ZIP').setInputFiles({
      name: 'Botany.zip',
      mimeType: 'application/zip',
      buffer: Buffer.from(zipSync(entries)),
    })
  await upload({ '../One.md': strToU8('No') })
  await expect(page.getByRole('alert')).toContainText('unsafe')
  await upload({
    'Leaves/One.md': strToU8('A leaf\n\n![[Fern.png|50]]'),
    'Leaves/Fern.png': Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIW2Ow5dq7HwAENQIi8c81aAAAAABJRU5ErkJggg==',
      'base64',
    ),
  })
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(body(page)).toContainText('A leaf')
  await expect(page.locator('.embedded-picture.loaded img')).toBeVisible()
  await page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated')
  await context.setOffline(true)
  await page.reload()
  await expect(page.locator('.embedded-picture.loaded img')).toBeVisible()
  await transfers(page)
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: /Export vault as ZIP/ }).click()
  expect((await download).suggestedFilename()).toBe('Botany · restored.zip')
})
