import { createHash } from 'node:crypto'
import { test, expect } from '@playwright/test'

const bytes = 'local fixture'
const build = {
  name: 'Windows',
  os: 'Windows',
  detail: 'x64 · Installer',
  size: bytes.length,
  file: 'Mininote-0.1.0-windows-x64.exe',
  sha256: createHash('sha256').update(bytes).digest('hex'),
}
const manifest = { version: '0.1.0', builds: [build] }

test('recognizes the file contents offline and handles a same-size mismatch', async ({
  page,
  context,
}) => {
  await page.route('**/downloads/release.json', (route) => route.fulfill({ json: manifest }))
  await page.goto('/?download')
  const check = page.getByRole('button', { name: 'Check a download' })
  await expect(check).toBeVisible()
  await page.locator('.edition-plate img').evaluate((img: HTMLImageElement) => img.decode())
  await check.focus()
  await page.keyboard.press('Enter')
  const back = page.getByRole('button', { name: 'Downloads', exact: true })
  await expect(back).toBeFocused()
  const traffic: string[] = []
  page.on('request', (req) => {
    if (req.method() !== 'GET' || req.url().includes('fixture')) traffic.push(req.method())
  })
  await context.setOffline(true)
  const input = page.locator('.file-check input')
  const file = {
    name: 'renamed (2).exe',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(bytes),
  }
  await input.setInputFiles(file)
  await expect(page.locator('.check-target')).toContainText('Matches Mininote 0.1.0')
  await expect(page.locator('.check-result')).toContainText('Windows')
  await input.setInputFiles({ ...file, buffer: Buffer.from('x' + bytes.slice(1)) })
  await expect(page.locator('.check-target')).toContainText('No match')
  await input.setInputFiles(file)
  await expect(page.locator('.check-target')).toContainText('Matches Mininote')
  await page.locator('.hash-list summary').click()
  await expect(page.locator('.published-hash code')).toHaveText(build.sha256)
  expect(traffic).toEqual([])
  await back.click()
  await expect(check).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.locator('.downloads')).toHaveCount(0)
})
test('dropping on the printed cover checks one file and never navigates away', async ({ page }) => {
  await page.route('**/downloads/release.json', (route) => route.fulfill({ json: manifest }))
  await page.goto('/?download')
  await page.locator('.download-row a').waitFor()
  const drop = async (count: number) =>
    page.locator('.edition').evaluate(
      (el, { count, bytes }) => {
        const data = new DataTransfer()
        for (let i = 0; i < count; i++) data.items.add(new File([bytes], 'fixture-' + i + '.exe'))
        const fire = (type: string) =>
          el.dispatchEvent(
            new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: data }),
          )
        return [fire('dragover'), fire('drop')]
      },
      { count, bytes },
    )
  expect(await drop(2)).toEqual([false, false])
  await expect(page.locator('.check-target')).toContainText('Choose one installer')
  expect(await drop(1)).toEqual([false, false])
  await expect(page.locator('.check-target')).toContainText('Matches Mininote')
  await expect(page.locator('.downloads')).not.toHaveClass(/receiving/)
  await expect(page).toHaveURL(/\?download$/)
})
test('recovers from an unavailable release and keeps every action in reach', async ({ page }) => {
  let attempt = 0
  await page.route('**/downloads/release.json', (route) =>
    ++attempt === 1 ? route.fulfill({ status: 503, body: 'Unavailable' }) : route.continue(),
  )
  await page.goto('/?download')
  const panel = page.locator('.downloads')
  await expect(panel.getByRole('link', { name: 'Open web app' })).toHaveAttribute('href', '/app')
  await expect(panel.getByRole('link', { name: 'GitHub' })).toHaveAttribute(
    'href',
    'https://github.com/z4mbo/mininote/releases',
  )
  await panel.getByRole('button', { name: 'Try again' }).click()
  await expect(page.locator('.download-row a')).toHaveCount(4)
  await page.evaluate(() => document.fonts.ready)
  for (const width of [1440, 768, 701, 699, 430, 390, 381, 375, 341, 320]) {
    await page.setViewportSize({ width, height: 568 })
    expect(
      await panel.evaluate(
        (el) => el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1,
      ),
      String(width),
    ).toBe(true)
    const links = panel.locator('.download-footer>*')
    expect(
      await links.evaluateAll((nodes) =>
        nodes.every((el) => el.getBoundingClientRect().height >= 44),
      ),
    ).toBe(true)
  }
  await panel.getByRole('button', { name: 'Check a download' }).click()
  await expect(page.locator('.check-target')).toContainText('Choose an installer')
  await page.locator('.hash-list summary').click()
  await expect(page.locator('.published-hash code')).toHaveCount(4)
  expect(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
})
