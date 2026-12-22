import { test, expect } from '@playwright/test'
import { body, button, newNote, source, start, title, write } from './helpers'

test('navigate sections in a long note and distinguish a heading from code', async ({ page }) => {
  await start(page)
  const rows = Array.from({ length: 45 }, (_, i) => 'Another paragraph in the margin. ' + i)
  const content = [
    '## First',
    '~~~python\n# Preprocess\n~~~',
    ...rows,
    '### On memory',
    ...rows,
    '## Postscript',
    'The last paragraph.',
    '## Last',
  ].join('\n\n')
  await write(page, content)
  await page.keyboard.press('Control+Shift+e')
  await expect(body(page)).toBeVisible()
  await page.keyboard.press('Control+Alt+o')
  const nav = page.getByRole('navigation', { name: 'On this page' })
  await expect(nav.getByRole('button')).toHaveCount(5)
  await nav.getByRole('button', { name: 'On memory' }).click()
  await expect(body(page).locator('h3')).toBeInViewport()
  const paper = page.locator('.document-scroll')
  await expect
    .poll(() =>
      paper.evaluate((el) =>
        Math.round(
          ((el.querySelector('h3')!.getBoundingClientRect().top - el.getBoundingClientRect().top) /
            el.clientHeight) *
            100,
        ),
      ),
    )
    .toBe(18)
  await expect(nav.locator('[aria-current]')).toHaveText('On memory')
  await nav.getByRole('button', { name: 'Postscript' }).click()
  await expect(body(page).getByRole('heading', { name: 'Last' })).toBeInViewport()
  await expect(nav.locator('[aria-current]')).toHaveText('Postscript')
  await nav.getByRole('button', { name: 'Kyoto in spring' }).click()
  await expect(title(page)).toBeInViewport()
  await page.keyboard.press('Escape')
  await expect(nav).toHaveCount(0)
  await page.keyboard.press('Control+Shift+e')
  await page.keyboard.press('Control+Alt+o')
  await nav.getByRole('button', { name: 'Last' }).click()
  await expect(source(page)).toBeFocused()
  await expect(source(page)).toHaveValue(content)
  expect(
    await source(page).evaluate((t: HTMLTextAreaElement) =>
      t.value.slice(t.selectionStart, t.selectionEnd),
    ),
  ).toBe('## Last')
})

test('follow incoming and outgoing links and open connections on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await start(page)
  await page.keyboard.press('Control+Alt+o')
  const sheet = page.getByRole('dialog', { name: 'Outline' })
  await expect(sheet.locator('.outline-ref')).toHaveCount(5)
  await expect(sheet.locator('.outline-ref').filter({ hasText: 'Packing list' })).toContainText(
    'A small bag for Kyoto in spring.',
  )
  await sheet.getByRole('button', { name: /^Links / }).click()
  await expect(sheet.locator('.outline-ref')).toHaveCount(2)
  await sheet.locator('.outline-ref').filter({ hasText: 'Packing list' }).click()
  await expect(sheet).toHaveCount(0)
  await expect(title(page)).toHaveValue('Packing list')
  await page.keyboard.press('Control+Alt+o')
  await sheet.locator('.outline-ref').filter({ hasText: 'Kyoto in spring' }).first().click()
  await expect(title(page)).toHaveValue('Kyoto in spring')
  await expect(body(page).getByRole('link', { name: 'Packing list' })).toBeInViewport()
  await page.keyboard.press('Control+Alt+o')
  await button(page, 'Related notes').click()
  await expect(page.locator('.related-spread')).toBeVisible()
  await expect(sheet).toHaveCount(0)
})

test('TeX chapter navigation selects source without starting the typesetter', async ({ page }) => {
  await start(page)
  await page.keyboard.press('Control+Shift+m')
  await page.getByLabel('New note title').fill('Essay')
  await page.getByLabel('File format').selectOption('.tex')
  await button(page, 'Create document').click()
  const document = page.getByLabel('LaTeX source', { exact: true })
  const original = ['\\chapter{Light}', '% \\section{Private}', '\\section*{Dusk}'].join('\n')
  await document.fill(original)
  await page.keyboard.press('Control+Alt+o')
  const nav = page.getByRole('navigation', { name: 'On this page' })
  await expect(nav.getByRole('button')).toHaveCount(3)
  await nav.getByRole('button', { name: 'Dusk' }).click()
  await expect(document).toBeFocused()
  expect(
    await document.evaluate((t: HTMLTextAreaElement) =>
      t.value.slice(t.selectionStart, t.selectionEnd),
    ),
  ).toBe('\\section*{Dusk}')
  await expect(document).toHaveValue(original)
  await expect(page.locator('.print-empty')).toHaveCount(0)
})

test('Escape puts away what the editor has open, and only then leaves focus mode', async ({
  page,
}) => {
  await start(page)
  await newNote(page, 'Layers')
  await body(page).click()
  await page.keyboard.type('some words')
  const focus = page.locator('.focus-mode')
  for (const [keys, open] of [
    [['Enter', '/'], '.suggestions'],
    [['Backspace', 'Backspace', 'Shift+Home'], '.format-menu'],
  ] as const) {
    await page.keyboard.press('Control+Shift+f')
    await expect(focus).toHaveCount(1)
    for (const key of keys) await page.keyboard.press(key)
    await expect(page.locator(open)).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.locator(open)).toBeHidden()
    await expect(focus).toHaveCount(1)
    await page.keyboard.press('Escape')
    await expect(focus).toHaveCount(0)
  }
  await page.keyboard.type('!')
  await expect(body(page)).toHaveText('some words!')
})
