import { test, expect, type Page } from '@playwright/test'
import { body, button, newNote, saved, start, title, write } from './helpers'

const selected = (page: Page) => page.locator('.calendar-days .selected')
async function calendar(page: Page, key = '') {
  await page.keyboard.press('Control+Alt+d')
  await expect(page.getByRole('grid', { name: 'Choose a day' })).toBeVisible()
  if (key) {
    await page.getByLabel('Go to date').fill(key)
    await expect(selected(page)).toHaveAttribute('data-date', key)
  }
}
async function today(page: Page) {
  const active = page.locator('.sidebar:not([inert])')
  if (!(await active.count())) await page.keyboard.press('Control+Backslash')
  await active.getByRole('button', { name: 'Today', exact: true }).click()
}
test('keyboard date changes, past entries, syncable defaults and one file per day', async ({
  page,
}) => {
  await start(page)
  await calendar(page, '2024-02-29')
  await selected(page).press('ArrowRight')
  await expect(selected(page)).toHaveAttribute('data-date', '2024-03-01')
  await selected(page).press('Home')
  await expect(selected(page)).toHaveAttribute('data-date', '2024-02-26')
  await selected(page).press('PageUp')
  await expect(selected(page)).toHaveAttribute('data-date', '2024-01-26')
  await page.getByLabel('Go to date').fill('2024-02-29')
  await selected(page).press('Enter')
  await expect(page.getByRole('dialog', { name: 'New daily note' })).toBeVisible()
  await expect(page.getByLabel('New note title')).toHaveValue('2024-02-29')
  await expect(page.getByLabel('New note title')).not.toBeEditable()
  await button(page, 'New folder').click()
  await page.locator('#folder').fill('Life/Days')
  await page.locator('#template').selectOption('daily-journal')
  await page.getByLabel('Use these settings for daily notes').check()
  await button(page, 'Create note').click()
  await expect(title(page)).toHaveValue('2024-02-29')
  await expect(body(page)).toContainText('2024-02-29 ·')
  await body(page).getByText('One small thing I noticed').click()
  await page.keyboard.press('End')
  await page.keyboard.press('Enter')
  await page.keyboard.type('I heard the first swallow.')
  await saved(page)
  await page.reload()
  await expect(body(page)).toBeVisible()
  await calendar(page, '2024-02-29')
  await expect(page.locator('.calendar-entry')).toContainText('I heard the first swallow.')
  await expect(selected(page)).toHaveAttribute('data-state', 'entry')
  await button(page, 'Daily note settings').click()
  await expect(page.getByLabel('Daily note folder')).toHaveValue('Life/Days')
  await expect(page.getByLabel('Daily note template')).toHaveValue('daily-journal')
  await button(page, 'Cancel').click()
  await page.locator('.calendar-entry').click()
  await expect(title(page)).toHaveValue('2024-02-29')
  await today(page)
  await expect(body(page)).toContainText('One small thing I noticed')
  const day = await page.evaluate(() => new Date().toLocaleDateString('sv-SE'))
  await expect(title(page)).toHaveValue(day)
  await saved(page)
  await today(page)
  await expect(title(page)).toHaveValue(day)
  await calendar(page)
  await expect(page.locator('.calendar-entry')).toContainText('Life/Days')
  await expect(page.getByText('Other entries')).toHaveCount(0)
})
test('custom template variables, journal links and dated mentions survive a restart', async ({
  page,
}) => {
  await start(page)
  await page.keyboard.press('Control+Shift+m')
  await button(page, 'Create template').click()
  await page.getByLabel('Template name').fill('Weather')
  await page.getByLabel('Template content').fill('{{date}} · {{time}}\n\n{{folder}} · {{Weather}}')
  await button(page, 'Save template').click()
  await expect(title(page)).toHaveValue('Weather')
  await calendar(page)
  await button(page, 'Daily note settings').click()
  await page.getByLabel('Daily note folder').fill('Diary')
  await page.getByLabel('Daily note template').selectOption('Templates/Weather.md')
  await button(page, 'Save defaults').click()
  await expect(selected(page)).toBeVisible()
  await page.keyboard.press('Escape')
  await newNote(page, 'A letter')
  await write(page, 'Meet at the bridge on [[2025-03-02]].')
  await page.keyboard.press('Control+Shift+e')
  await page.getByRole('link', { name: '2025-03-02', exact: true }).click()
  await expect(page.getByLabel('New note title')).toHaveValue('2025-03-02')
  await expect(page.locator('#folder')).toHaveValue('Diary')
  await page.getByLabel('Weather', { exact: true }).fill('Misty')
  await button(page, 'Create note').click()
  await expect(body(page)).toContainText('2025-03-02')
  await expect(body(page)).toContainText('Diary · Misty')
  await saved(page)
  await page.reload()
  await expect(body(page)).toBeVisible()
  await calendar(page, '2025-03-02')
  await expect(page.locator('.calendar-entry')).toContainText('Diary · Misty')
  await expect(page.getByText('Mentions this day')).toBeVisible()
  await page.locator('.calendar-pages button').filter({ hasText: 'A letter' }).click()
  await expect(title(page)).toHaveValue('A letter')
  await today(page)
  await expect(page.getByLabel('Weather', { exact: true })).toBeVisible()
  await page.getByLabel('Weather', { exact: true }).fill('Sunny')
  await button(page, 'Create note').click()
  await expect(body(page)).toContainText('Diary · Sunny')
  await calendar(page, '2026-03-02')
  await expect(page.getByText('Also on this date')).toBeVisible()
  await page.locator('.calendar-pages button').filter({ hasText: '2025-03-02' }).click()
  await expect(body(page)).toContainText('Diary · Misty')
})

for (const { colorScheme, width, height } of [
  { colorScheme: 'light', width: 390, height: 844 },
  { colorScheme: 'dark', width: 320, height: 568 },
] as const)
  test(`the painting does not show through Close in a ${colorScheme} calendar`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme })
    await page.setViewportSize({ width, height })
    await start(page)
    await calendar(page)
    const sheet = page.locator('.dialog.calendar')
    const close = sheet.getByRole('button', { name: 'Close', exact: true })
    const settings = sheet.getByRole('button', { name: 'Daily note settings', exact: true })
    const look = (el: Element) => {
      const { color, backgroundColor } = getComputedStyle(el)
      return { color, backgroundColor }
    }
    await page.mouse.move(0, 0)
    const quiet = await settings.evaluate(look)
    // Without an alpha, or the picture would come through.
    expect(quiet.backgroundColor).toMatch(/^rgb\(/)
    expect(await close.evaluate(look)).toEqual(quiet)
    for (const control of [close, settings]) {
      await control.hover()
      expect((await control.evaluate(look)).backgroundColor).toBe(quiet.backgroundColor)
    }
  })
