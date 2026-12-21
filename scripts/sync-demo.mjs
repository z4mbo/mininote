import { randomUUID } from 'node:crypto'
export async function showSync(page, name) {
  const dialog = page.locator('dialog')
  await dialog.locator('.sync-route').waitFor()
  if (name.startsWith('syncCloud'))
    await dialog.getByRole('button', { name: 'Mininote Cloud' }).click()
  if (name.startsWith('syncTo') || name.startsWith('syncMerge')) {
    const origin = 'https://notes.example.org'
    await page.route(origin + '/**', (route) =>
      route.fulfill({
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Headers': 'authorization',
          'Access-Control-Expose-Headers': 'ETag',
          ETag: '"sample"',
        },
        json: {
          schema: 1,
          files: Array.from({ length: 36 }, (_, i) => ({
            path: 'Study/Page ' + (i + 1) + '.md',
            hash: 'a'.repeat(64),
            size: 320,
            modified: 10,
          })),
        },
      }),
    )
    await dialog.getByLabel('Server address').fill(origin)
    await dialog.locator('[type=password]').fill(randomUUID())
    await dialog.getByRole('button', { name: 'Check vault' }).click()
    await dialog.locator('.sync-option').first().waitFor()
    if (name.startsWith('syncToFolder')) await dialog.getByText('Keep files in a folder').click()
    if (name.startsWith('syncToFolderReady')) {
      await page.evaluate(() =>
        Object.defineProperty(window, 'showDirectoryPicker', {
          value: async () => {
            const root = await navigator.storage.getDirectory()
            return root.getDirectoryHandle('Field notes', { create: true })
          },
        }),
      )
      await dialog.locator('.sync-folder').click()
      await dialog.getByText('Field notes').waitFor()
    }
    if (name.startsWith('syncMerge')) await dialog.getByText('Sync Personal').click()
  }
  await dialog.getByRole('heading').first().click()
  await page.evaluate(async () => {
    await document.fonts.ready
    await Promise.all([...document.images].map((img) => img.decode().catch(() => {})))
  })
}
