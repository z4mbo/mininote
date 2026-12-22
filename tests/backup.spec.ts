import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate'
import { body, button, newNote, saved, start, title, write } from './helpers'
test.use({ serviceWorkers: 'allow' })
async function vaults(page: Page) {
  // The drawer can still be fading out when a quick restore finishes.
  const active = page.locator('.sidebar:not([inert]) .vault-switch')
  if (!(await active.count())) await page.keyboard.press('Control+Backslash')
  await active.click()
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

test('opt-in image copies update just the chosen links, leave originals and never copy code or remote files', async ({
  page,
}) => {
  const writes: string[] = []
  page.on('request', (req) => {
    if (req.method() !== 'GET') writes.push(req.method())
  })
  await start(page)
  await transfers(page)
  const picture = await readFile('public/art/great-wave-small.webp')
  const md =
    '![[Sky.webp|100]]\n\n![Drawing](../Art/Sky.webp)\n\n![[Sea.webp|84]]\n\n`![[Sky.webp]]`'
  const zip = zipSync({
    'Notes/One.md': strToU8(md),
    'Art/Sky.webp': picture,
    'Art/Sea.webp': picture,
  })
  await page
    .getByLabel('Select backup ZIP')
    .setInputFiles({ name: 'Study.zip', mimeType: 'application/zip', buffer: Buffer.from(zip) })
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('.embedded-picture.loaded')).toHaveCount(3)
  await transfers(page)
  await page.getByText('Copy linked images for sync').click()
  const copy = page.getByRole('button', { name: /Copy .*and update links/ })
  await expect(copy).toBeDisabled()
  await page.getByLabel('Art/Sky.webp').check()
  await copy.click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.reload()
  await expect(page.locator('.embedded-picture.loaded')).toHaveCount(3)
  await page.keyboard.press('Control+Shift+e')
  const text = await page.locator('textarea.source').inputValue()
  expect(text).toContain('![[Attachments/mn-')
  expect(text).toContain('webp|100]]')
  expect(text).toContain('![Drawing](../Attachments/mn-')
  expect(text).toContain('![[Sea.webp|84]]')
  expect(text).toContain('`![[Sky.webp]]`')
  await transfers(page)
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: /Export vault as ZIP/ }).click()
  const files = unzipSync(await readFile(await (await download).path()))
  expect(files['Art/Sky.webp']).toBeUndefined()
  expect(files['Art/Sea.webp']).toBeTruthy()
  expect(Object.keys(files).filter((key) => key.startsWith('Attachments/'))).toHaveLength(1)
  expect(writes).toEqual([])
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
  // The app itself waits five seconds before it prepares to work offline.
  await page.waitForFunction(
    () => navigator.serviceWorker.controller?.state === 'activated',
    null,
    { timeout: 20000 },
  )
  await context.setOffline(true)
  await page.reload()
  await expect(page.locator('.embedded-picture.loaded img')).toBeVisible()
  await transfers(page)
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: /Export vault as ZIP/ }).click()
  expect((await download).suggestedFilename()).toBe('Botany · restored.zip')
})
