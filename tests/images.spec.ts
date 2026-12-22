import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { body, button, newNote, saved, source, start } from './helpers'

const fixture = 'public/art/great-wave-small.webp'
const loaded = (page: Page) => page.locator('.embedded-picture.loaded img')
async function draft(page: Page) {
  await start(page)
  await newNote(page, 'Seascape')
  await body(page).click()
  await page.keyboard.type('Art library')
  await page.keyboard.press('Enter')
}
test('insert from a slash, zoom, switch source, move the note and reopen', async ({ page }) => {
  await draft(page)
  // Enable browser file picker interception before dispatching the shortcut.
  const chooser = page.waitForEvent('filechooser')
  await page.keyboard.type('/image')
  await expect(page.locator('.suggestions,.slash-menu')).toContainText('Save a picture')
  await page.keyboard.press('Enter')
  // From memory: WebKit on Windows randomly refuses a disk file whose modified time is a whole second.
  const file = {
    name: 'great-wave-small.webp',
    mimeType: 'image/webp',
    buffer: await readFile(fixture),
  }
  await (await chooser).setFiles(file)
  await expect(loaded(page)).toBeVisible()
  await button(page, 'View great-wave-small').click()
  await expect(page.locator('.image-dialog img')).toBeVisible()
  await page.keyboard.press('Escape')
  await body(page).focus()
  await page.keyboard.press('Control+Shift+e')
  await expect(source(page)).toHaveValue(
    /^Art library\n\n!\[great-wave-small\]\(Attachments\/mn-[a-f0-9]{64}\.webp\)\s*$/,
  )
  await page.keyboard.press('Control+Shift+e')
  await expect(page.locator('.prose > p > .embedded-picture.loaded')).toHaveCount(1)
  await page.keyboard.press('Escape')
  await button(page, 'Note options').click()
  await button(page, 'Move to…').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Travel', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.keyboard.press('Control+Shift+e')
  await expect(source(page)).toHaveValue(/\(\.\.\/Attachments\/mn-/)
  await saved(page)
  await page.reload()
  await expect(loaded(page)).toBeVisible()
  await body(page).focus()
  await page.keyboard.press('Control+End')
  await page.keyboard.press('Enter')
  await page.keyboard.type('Ocean study')
  await expect(body(page)).toContainText('Ocean study')
  await saved(page)
  await page.reload()
  await expect(body(page)).toContainText('Ocean study')
  await expect(loaded(page)).toHaveCount(1)
})
test('clipboard paste and drop create images without a network upload', async ({ page }) => {
  const uploads: string[] = []
  page.on('request', (req) => {
    if (req.method() !== 'GET') uploads.push(req.method())
  })
  await draft(page)
  const base64 = (await readFile(fixture)).toString('base64')
  for (const kind of ['paste', 'drop'] as const) {
    const intercepted = await body(page).evaluate(
      (element, { base64, kind }) => {
        const transfer = new DataTransfer()
        transfer.items.add(
          new File([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], kind + '.webp', {
            type: 'image/webp',
          }),
        )
        const { x, y } = element.getBoundingClientRect()
        const event = new Event(kind, { bubbles: true, cancelable: true })
        Object.defineProperties(event, {
          [kind === 'paste' ? 'clipboardData' : 'dataTransfer']: { value: transfer },
          clientX: { value: x + 10 },
          clientY: { value: y + 10 },
        })
        return !element.dispatchEvent(event)
      },
      { base64, kind },
    )
    expect(intercepted).toBe(true)
    await expect(loaded(page)).toHaveCount(kind === 'paste' ? 1 : 2)
  }
  await saved(page)
  await page.reload()
  await expect(loaded(page)).toHaveCount(2)
  await page.keyboard.press('Control+Shift+e')
  const matches = (await source(page).inputValue()).match(/mn-[a-f0-9]{64}\.webp/g)
  expect(matches).toHaveLength(2)
  expect(new Set(matches).size).toBe(1)
  expect(uploads).toEqual([])
  await page.keyboard.press('Control+Shift+e')
  await button(page, 'View paste').click()
  const modal = page.locator('.image-dialog')
  await expect(modal).toBeVisible()
  await page.keyboard.press('ArrowRight')
  await expect(modal.locator('img')).toHaveAttribute('alt', 'drop')
  await button(page, 'Zoom in').click()
  await expect(button(page, 'Fit to window')).toHaveText('135%')
  await button(page, 'Next image').click()
  await expect(modal.locator('img')).toHaveAttribute('alt', 'paste')
  await expect(button(page, 'Fit to window')).toHaveText('100%')
  await button(page, 'Edit description').click()
  await page.getByLabel('Image description').fill('A small distant mountain')
  await button(page, 'Save description').click()
  await expect(modal).toHaveCount(0)
  await expect(button(page, 'View A small distant mountain')).toBeVisible()
  await saved(page)
  await page.reload()
  await expect(button(page, 'View A small distant mountain')).toBeVisible()
})
