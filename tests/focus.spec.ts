import { test, expect, type Page } from '@playwright/test'
import { pasta } from '../src/landing/pasta'
import { body, button, find, start, title, write } from './helpers'

const dialog = (page: Page, name: string) => page.getByRole('dialog', { name })

test('a closed dialog gives the keyboard back to the words', async ({ page }) => {
  await start(page)
  const line = body(page).getByText('getting lost')
  await line.click()
  await page.keyboard.press('End')
  for (const [keys, name] of [
    ['Control+k', 'Find a note'],
    ['Control+,', 'Settings'],
  ]) {
    await page.keyboard.press(keys)
    await expect(dialog(page, name)).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(dialog(page, name)).toHaveCount(0)
    await page.keyboard.type('Zq')
  }
  await expect(body(page)).toContainText('ZqZq')
  await title(page).click()
  await page.keyboard.press('Control+k')
  await page.keyboard.press('Escape')
  await expect(title(page)).toBeFocused()
})

test('a dialog opened from a menu returns to the button of that menu', async ({ page }) => {
  await start(page)
  const options = button(page, 'Note options')
  await options.focus()
  await page.keyboard.press('Enter')
  await button(page, 'Move to…').focus()
  await page.keyboard.press('Enter')
  await expect(dialog(page, 'Move note to')).toBeVisible()
  await expect(page.locator('.popover')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(options).toBeFocused()

  await button(page, 'Notes').click()
  await button(page, 'More').focus()
  await page.keyboard.press('Enter')
  await button(page, 'Settings').focus()
  await page.keyboard.press('Enter')
  await dialog(page, 'Settings').getByRole('button', { name: 'Close' }).click()
  await expect(button(page, 'More')).toBeFocused()
})

test('Escape closes a menu and leaves the panel beneath it open', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await start(page)
  const list = page.locator('.popover')
  await button(page, 'Notes').click()
  await button(page, 'More').click()
  await expect(list).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(list).toHaveCount(0)
  await expect(button(page, 'Notes')).toHaveAttribute('aria-expanded', 'true')
  await page.keyboard.press('Escape')
  await expect(button(page, 'Notes')).toHaveAttribute('aria-expanded', 'false')

  await button(page, 'Assistant').click()
  await button(page, 'Commands').click()
  await expect(list).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(list).toHaveCount(0)
  await expect(page.locator('.assistant')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('.assistant')).toHaveCount(0)
})

test('a menu closes once the keyboard leaves it, but not for its own button', async ({ page }) => {
  await start(page)
  const options = button(page, 'Note options')
  const list = page.locator('.note-menu')
  await options.click()
  await options.focus()
  await button(page, 'Move to trash').focus()
  await expect(list).toBeVisible()
  await options.focus()
  await expect(list).toBeVisible()
  await title(page).focus()
  await expect(list).toHaveCount(0)
  await expect(title(page)).toBeFocused()
})

test('a view gives the caret back, and a new page takes the keyboard', async ({ page }) => {
  await start(page)
  const line = body(page).getByText('getting lost')
  await line.click()
  await page.keyboard.press('End')
  for (const [keys, view, word] of [
    ['Control+g', '.graph-view', ' graph'],
    ['Control+Shift+l', '.study-view', ' study'],
  ]) {
    await page.keyboard.press(keys)
    await expect(page.locator(view).getByRole('heading', { level: 1 })).toBeFocused()
    await page.keyboard.press('Escape')
    await page.keyboard.type(word)
  }
  await expect(line).toHaveText(/lost\. graph study$/)

  // Reached with the keyboard, the way out does not turn into the assistant.
  await title(page).click()
  await button(page, 'Notes').click()
  await page.locator('.sidebar').getByRole('button', { name: 'Graph', exact: true }).click()
  await button(page, 'Back to notes').focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('.graph-view')).toHaveCount(0)
  await page.keyboard.press('Enter')
  await expect(page.locator('.assistant')).toHaveCount(0)

  const sheet = page.locator('.document-scroll')
  await (await find(page, 'packing')).first().waitFor()
  await page.keyboard.press('Enter')
  await expect(title(page)).toHaveValue('Packing list')
  await expect(sheet).toBeFocused()
  await button(page, 'Note options').click()
  await button(page, 'Move to trash').click()
  await expect(title(page)).not.toHaveValue('Packing list')
  await expect(sheet).toBeFocused()
})

test('Escape answers the dialog on top, and the browser never closes one alone', async ({
  page,
}) => {
  await start(page)
  await write(page, pasta)
  await button(page, 'Note options').click()
  await button(page, 'Cook this recipe').click()
  await button(page, 'Start timer for 9 minutes').press('Enter')
  await expect(button(page, 'Go to timer on step 1')).toBeFocused()
  const cooking = dialog(page, 'Cooking mode')
  const question = dialog(page, 'Stop the timer?')
  for (let i = 0; i < 2; i++) {
    await page.keyboard.press('Escape')
    await expect(question).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(question).toHaveCount(0)
    await expect(cooking).toBeVisible()
  }
  // A phone may close a dialog that has already refused once.
  await cooking.evaluate((e: HTMLDialogElement) => e.close())
  await expect(question).toBeVisible()
  await button(page, 'Stop and close').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.keyboard.press('Control+k')
  await expect(dialog(page, 'Find a note')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('body')).toHaveCSS('overflow', 'visible')
})

test('focus mode keeps what the assistant made, and one Escape leaves it', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await start(page)
  await body(page).getByText('getting lost').click()
  await page.keyboard.press('End')
  await page.keyboard.press('Control+p')
  await page.getByLabel('Search commands').fill('quiz')
  await page.keyboard.press('Enter')
  await button(page, 'Create practice set').click()
  const deck = page.locator('.ai-deck')
  await expect(deck).toBeVisible()
  await page.keyboard.press('Control+Shift+f')
  await expect(deck).toBeHidden()
  await expect(body(page)).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.locator('.focus-mode')).toHaveCount(0)
  await expect(deck).toBeVisible()
  await page.keyboard.type(' again')
  await expect(body(page)).toContainText('getting lost. again')
  // Nor does Escape throw it away from the text beside it.
  await page.keyboard.press('Escape')
  await expect(deck).toBeVisible()
})

test('a corner shows its label to Tab, not when focus is handed back', async ({ page }) => {
  await start(page)
  const assistant = button(page, 'Assistant')
  const label = assistant.locator('.corner-hint')
  await assistant.click()
  await expect(page.locator('.assistant')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(assistant).toBeFocused()
  await expect(label).toBeHidden()
  await page.mouse.move(600, 500)
  await button(page, 'Notes').focus()
  await page.keyboard.press('Tab')
  await expect(assistant).toBeFocused()
  await expect(label).toBeVisible()
})

test('a closed surface leaves an inert copy that takes nothing with it', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await start(page)
  // Look at the copy in the frame it appears, before it is gone again.
  await page.evaluate(() => {
    const seen: string[] = []
    Object.assign(window, { seen })
    new MutationObserver((records) => {
      for (const { addedNodes } of records)
        for (const node of addedNodes)
          if (node instanceof HTMLElement && node.classList.contains('leaving'))
            seen.push(
              [
                node.classList[0],
                node.inert,
                node.hasAttribute('open'),
                node.querySelectorAll('[id]').length,
                node.contains(document.activeElement),
              ].join(' '),
            )
    }).observe(document.body, { childList: true, subtree: true })
  })
  await body(page).click()
  await page.keyboard.press('Control+k')
  await expect(page.getByLabel('Search notes')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.locator('dialog, .leaving')).toHaveCount(0)
  await expect(body(page)).toBeFocused()
  await button(page, 'Note options').click()
  await page.keyboard.press('Escape')
  await expect(page.locator('.popover')).toHaveCount(0)
  expect(await page.evaluate(() => (window as unknown as { seen: string[] }).seen)).toEqual([
    'dialog true false 0 false',
    'popover true false 0 false',
  ])
})

test('the words keep their lines while the sheet narrows between two panels', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 800 })
  await start(page)
  const box = async (name: string) => (await page.locator(name).boundingBox())!
  const before = await box('.paper')
  await button(page, 'Notes').click()
  await button(page, 'Assistant').click()
  await expect(page.locator('.assistant')).toBeVisible()
  expect((await box('.paper')).width).toBeCloseTo(before.width, 1)
  // Here the column has to give way, and still keeps clear of the edge.
  await page.setViewportSize({ width: 1280, height: 800 })
  const sheet = await box('.work-area')
  const paper = await box('.paper')
  expect(paper.x - sheet.x).toBeGreaterThan(36)
  expect(sheet.x + sheet.width - paper.x - paper.width).toBeGreaterThan(36)
})

test('a folder folds away and takes its notes with it', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await start(page)
  await button(page, 'Notes').click()
  const index = page.locator('.sidebar')
  const folder = index.getByRole('button', { name: 'Travel', exact: true })
  const note = index.locator('.note-row', { hasText: 'Packing list' })
  await folder.focus()
  await page.keyboard.press('ArrowLeft')
  // The arrow keys pass over names that are still folding away.
  await page.keyboard.press('ArrowDown')
  await expect(index.getByRole('button', { name: 'Ideas' })).toBeFocused()
  await expect(note).toHaveCount(0)
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('ArrowRight')
  await expect(note).toBeVisible()
  await expect(index.locator('.folding, .unfolding')).toHaveCount(0)
})

test('Escape goes back one step, and the caret is kept when the view changes', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await start(page)
  // Out of the title, beside something the assistant made.
  await page.keyboard.press('Control+]')
  await page.getByLabel('AI instructions').pressSequentially('/quiz')
  await page.keyboard.press('Enter')
  await button(page, 'Create practice set').click()
  await expect(page.locator('.ai-deck')).toBeVisible()
  await title(page).click()
  await page.keyboard.type('x')
  await page.keyboard.press('Escape')
  await expect(title(page)).toHaveValue('Kyoto in spring')
  await page.keyboard.press('Escape')
  await expect(page.locator('.ai-deck')).toBeVisible()

  // Out of the passages a search found, which stand in for the page.
  await page.keyboard.press('Control+Shift+j')
  await page.getByLabel('Ask your vault', { exact: true }).fill('camera')
  await page.keyboard.press('Enter')
  await expect(page.locator('.recall-results')).toBeVisible()
  await expect(page.getByRole('main')).toHaveCount(1)
  await page.keyboard.press('Escape')
  await expect(page.locator('.recall-results')).toHaveCount(0)
  await expect(page.locator('.recall-mode')).toHaveCount(1)
  await page.keyboard.press('Escape')
  await expect(page.locator('.recall-mode')).toHaveCount(0)
  await expect(page.locator('.assistant')).toBeVisible()

  await body(page).locator('p').first().click()
  await page.keyboard.press('Control+Shift+e')
  await expect(page.locator('textarea.source')).toBeFocused()
  await page.keyboard.press('Control+Shift+e')
  await expect(body(page)).toBeFocused()

  await page.keyboard.press('Control+g')
  await expect(page.locator('.graph-view')).toBeVisible()
  await page.keyboard.press('Control+Shift+f')
  await expect(page.locator('.graph-view')).toHaveCount(0)
  await expect(page.locator('.focus-mode')).toHaveCount(1)
})

test('closing the notes on the page already open gives the focus back', async ({ page }) => {
  await page.setViewportSize({ width: 820, height: 1180 })
  await start(page)
  await page.keyboard.press('Control+[')
  const row = page.locator('.sidebar .note-row', { hasText: 'Kyoto in spring' }).first()
  await row.press('Enter')
  await expect(button(page, 'Notes')).toHaveAttribute('aria-expanded', 'false')
  await expect(page.locator('body')).not.toBeFocused()
})
