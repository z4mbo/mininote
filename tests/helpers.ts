import { expect, type Page } from '@playwright/test'

export const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
export const title = (page: Page) => page.getByLabel('Note title', { exact: true })
export const body = (page: Page) => page.locator('.paper .prose')
export const source = (page: Page) => page.locator('.paper textarea.source')
export async function write(page: Page, text: string) {
  if (!(await source(page).count())) await page.keyboard.press('Control+Shift+e')
  await source(page).fill(text)
  await page.keyboard.press('Escape')
}
// The assistant's commands wait behind its slash.
export async function command(page: Page, name: string) {
  await button(page, 'Commands').click()
  await page.locator('.ai-commands').getByText(name, { exact: true }).click()
}
export async function saved(page: Page) {
  await page.keyboard.press('Control+s')
  await expect(page.getByText('Saved', { exact: true }).first()).toBeVisible()
}
export async function newNote(page: Page, name: string) {
  await page.keyboard.press('Control+Shift+m')
  await page.getByLabel('New note title').fill(name)
  await button(page, 'Create note').click()
  await expect(title(page)).toHaveValue(name)
}
export async function find(page: Page, text: string) {
  await page.keyboard.press('Control+k')
  await page.getByLabel('Search notes').fill(text)
  return page.locator('.search-results strong')
}
// Everything that was arriving has arrived, so a place measured now is where it stays.
export const settled = (page: Page) =>
  page.evaluate(async () => {
    await Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {})))
  })
export async function start(page: Page, path = '/app') {
  await page.goto(path)
  await expect(body(page)).toBeVisible()
}
