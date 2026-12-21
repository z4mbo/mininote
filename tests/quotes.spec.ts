import { test, expect, type Page } from '@playwright/test'
import { start, button, body, source, title, newNote, write, saved } from './helpers'

const modal = (page: Page) => page.getByRole('dialog', { name: 'Save a passage' })
async function select(page: Page, phrase: string) {
  const p = body(page).locator('p').filter({ hasText: phrase }).first()
  await p.click()
  await p.evaluate((el, needle) => {
    const text = el.firstChild!
    const index = text.textContent!.indexOf(needle)
    const selection = getSelection()!
    const range = document.createRange()
    range.setStart(text, index)
    range.setEnd(text, index + needle.length)
    selection.removeAllRanges()
    selection.addRange(range)
  }, phrase)
  await expect(button(page, 'Save passage as note')).toBeVisible()
}

test('quote a chapter, write an observation, keep the same page and jump back after reload', async ({
  page,
}) => {
  const writes: string[] = []
  page.on('request', (req) => {
    if (req.method() !== 'GET') writes.push(req.method())
  })
  await start(page)
  await newNote(page, 'Notes on light')
  const phrase = 'The river changes color at dawn.'
  const blocks = Array.from({ length: 42 }, (_, i) => 'A different observation on day ' + i + '.')
  const original = [
    '## Morning',
    ...blocks,
    '### Along the river',
    phrase + ' Take a camera.',
    ...blocks,
  ].join('\n\n')
  await write(page, original)
  await page.keyboard.press('Control+Shift+e')
  await select(page, phrase)
  await page.keyboard.press('Control+Alt+h')
  await expect(modal(page)).toBeVisible()
  await expect(modal(page).getByText('Along the river')).toBeVisible()
  await expect(page.getByLabel('Passage title')).toHaveValue('The river changes color at dawn')
  await page.getByLabel('Passage title').fill('Light on water')
  await page.getByLabel('Your thoughts').fill('Try an early walk.')
  await page.getByLabel('Save to').selectOption(':new')
  await page.getByLabel('New folder path').fill('../Bad')
  await expect(button(page, 'Save passage')).toBeDisabled()
  await page.getByLabel('New folder path').fill('Reading/Highlights')
  await page.keyboard.press('Control+Enter')
  await expect(modal(page)).not.toBeVisible()
  await expect(title(page)).toHaveValue('Notes on light')
  await expect(body(page).getByText(phrase, { exact: false })).toBeInViewport()
  await page.locator('.show-clipping').click()
  await expect(title(page)).toHaveValue('Light on water')
  await expect(body(page).locator('blockquote')).toHaveText(phrase)
  await expect(body(page).locator('.wiki-link')).toHaveText('Notes on light · Along the river')
  await saved(page)
  await page.reload()
  await expect(title(page)).toHaveValue('Light on water')
  await page.keyboard.press('Control+Shift+e')
  await expect(source(page)).toHaveValue(
    /^> The river changes color at dawn\.\n\n— \[\[\/[^#]+#Along%20the%20river\|Notes on light · Along the river\]\]\n\nTry an early walk\.$/,
  )
  await page.keyboard.press('Control+Shift+e')
  await body(page).locator('.wiki-link').click()
  await expect(title(page)).toHaveValue('Notes on light')
  await expect(body(page).getByText(phrase, { exact: false })).toBeInViewport()
  await page.keyboard.press('Control+Shift+e')
  await expect(source(page)).toHaveValue(original)
  expect(writes).toEqual([])
})

test('AI selection offers a local quote, and the short phone layout fits multi-line titles', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 570 })
  await start(page)
  await select(page, 'The city is quietest just before sunrise.')
  await button(page, 'AI actions for selection').click()
  await page.getByRole('menuitem', { name: 'Create a note' }).click()
  await button(page, 'Save passage without AI').click()
  const name = page.getByLabel('Passage title')
  await expect(name).toBeVisible()
  expect(
    await name.evaluate(
      (el) => el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1,
    ),
  ).toBe(true)
  await expect(button(page, 'Save passage')).toBeInViewport({ ratio: 0.99 })
  await button(page, 'Save passage').click()
  await page.locator('.show-clipping').click()
  await expect(title(page)).toHaveValue('The city is quietest just before sunrise')
  await body(page).getByRole('link', { name: 'Kyoto in spring' }).click()
  await expect(title(page)).toHaveValue('Kyoto in spring')
})

test('a remote edit blocks stale clips and retains the unsaved reflection', async ({
  page,
  context,
}) => {
  await start(page)
  const other = await context.newPage()
  await start(other)
  await select(page, 'The city is quietest')
  await button(page, 'Save passage as note').click()
  await page.getByLabel('Your thoughts').fill('My own idea.')
  await write(other, 'This page has changed.')
  await saved(other)
  await expect(button(page, 'Save passage')).toBeDisabled()
  await expect(modal(page).getByRole('alert')).toContainText('source changed')
  await expect(page.getByLabel('Your thoughts')).toHaveValue('My own idea.')
  await page.keyboard.press('Escape')
  await expect(body(page)).toHaveText('This page has changed.')
})

test('source mode quotes literal Markdown without activating another link', async ({ page }) => {
  await start(page)
  await newNote(page, 'Literal text')
  const phrase = '[[Cameras]] and $12'
  const contents = '## Study\n\n' + phrase
  await write(page, contents)
  await source(page).focus()
  await source(page).evaluate(
    (t: HTMLTextAreaElement, n) => t.setSelectionRange(n, t.value.length),
    contents.indexOf(phrase),
  )
  await page.keyboard.press('Control+Alt+h')
  await page.getByLabel('Passage title').fill('A small amount')
  await button(page, 'Save passage').click()
  await page.locator('.show-clipping').click()
  await expect(title(page)).toHaveValue('A small amount')
  await expect(body(page).locator('blockquote')).toHaveText(phrase)
  await expect(body(page).locator('.wiki-link')).toHaveCount(1)
})
