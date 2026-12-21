import { test, expect, type Page } from '@playwright/test'
import { button, source, title, body, newNote, start, write, saved } from './helpers'

const question = 'What did I plan for Kyoto and my camera?'
const ask = async (page: Page, q = question) => {
  await page.keyboard.press('Control+Shift+j')
  const box = page.getByLabel('Ask your vault', { exact: true })
  await box.fill(q)
  await box.press('Enter')
  await expect(page.locator('.recall-excerpt').first()).toBeVisible()
  return box
}
const connect = async (page: Page, provider: string) => {
  await button(page, 'Connect AI').click()
  if (provider !== 'chat') {
    await page.getByRole('tab', { name: 'API key' }).click()
    await page.getByLabel('Provider', { exact: true }).selectOption(provider)
  }
  if (provider !== 'chat') await page.getByLabel('API key', { exact: true }).fill('model-test-only')
  await button(page, 'Use connection').click()
}
async function raw(page: Page) {
  if (!(await source(page).count())) await page.keyboard.press('Control+Shift+e')
  return source(page)
}

test('reads only opted-in excerpts and preserves citations through save, reload and navigation', async ({
  page,
}) => {
  const sent: Array<{ input: string; store: boolean }> = []
  await page.route('https://api.openai.com/**', async (route) => {
    const req = route.request()
    expect(req.url()).toBe('https://api.openai.com/v1/responses')
    expect(req.headers().authorization).toBe('Bearer model-test-only')
    expect(req.headers().referer).toBeUndefined()
    sent.push(req.postDataJSON())
    const trip = sent[0].input.includes('[1] Travel checklist') ? 1 : 2
    await route.fulfill({
      json: {
        output_text: 'Travel after sunrise. [' + trip + ']\n\nTake a camera. [' + (3 - trip) + ']',
      },
    })
  })
  await start(page)
  await newNote(page, 'Travel checklist')
  await write(
    page,
    '---\nsecret: SECRET_YAML\n---\n\nNOT_THE_PASSAGE.\n\nTravel after sunrise in Kyoto. <!-- HIDDEN_COMMENT -->\n\nNEVER_SHARE_THIS.',
  )
  const box = await ask(page)
  await button(page, 'Clear selection').click()
  await page.locator('.recall-check[aria-label*="Travel checklist"]').click()
  await page.locator('.recall-check[aria-label*="Packing list"]').click()
  await expect(page.locator('.recall-excerpt.selected')).toHaveCount(2)
  await connect(page, 'openai')
  const submit = button(page, 'Ask AI')
  await expect(submit).toBeEnabled()
  await box.fill('another question')
  await expect(submit).toBeDisabled()
  await box.fill(question)
  expect(sent).toHaveLength(0)
  await submit.click()
  await expect(page.locator('.source-marker')).toHaveCount(2)
  expect(sent).toHaveLength(1)
  expect(sent[0].store).toBe(false)
  expect(sent[0].input).toContain(question)
  expect(sent[0].input).toContain('Travel after sunrise in Kyoto.')
  expect(sent[0].input).toContain('Film camera')
  expect(sent[0].input).not.toMatch(
    /SECRET_YAML|NOT_THE_PASSAGE|HIDDEN_COMMENT|NEVER_SHARE_THIS|Portra|\.md|Travel\/Packing/,
  )
  await page.locator('.source-marker').first().click()
  await button(page, 'Read in context').click()
  await expect(page.locator('.window-body mark')).toContainText('Travel after sunrise')
  await expect(page.locator('.window-body')).toContainText('NOT_THE_PASSAGE')
  await page.keyboard.press('Escape')
  await expect(page.locator('.source-window')).toHaveCount(0)
  await expect(page.locator('.cited-text')).toBeVisible()
  await page.locator('.ai-review .form input').fill('Departure')
  await page.locator('.ai-directory select').selectOption({ label: 'Travel' })
  await button(page, 'Save note').click()
  await expect(title(page)).toHaveValue('Departure')
  await saved(page)
  await page.reload()
  await expect(title(page)).toHaveValue('Departure')
  await expect(await raw(page)).toHaveValue(/\[\[\/Travel checklist\|Travel checklist\]\]/)
  await expect(source(page)).toHaveValue(/\[\[\/Travel\/Packing list\|Packing list\]\]/)
  await ask(page)
  await expect(button(page, 'Connect AI')).toBeVisible()
  expect(sent).toHaveLength(1)
})

test('keeps chat handoff explicit, warns about invalid references, and supports revision', async ({
  page,
}) => {
  await start(page)
  await page.keyboard.press('Control+j')
  await page.getByText('Ask your vault', { exact: true }).click()
  await button(page, 'Kyoto in spring').click()
  await connect(page, 'chat')
  await button(page, 'Prepare prompt').click()
  await page.getByText('View prompt', { exact: true }).click()
  await expect(page.getByLabel('Prepared prompt')).toHaveValue(/Kyoto in spring/)
  await page.getByLabel('Chat reply').fill('Sample [1]. Missing [9].')
  await button(page, 'Review reply').click()
  await expect(page.locator('.source-marker')).toHaveCount(1)
  await expect(page.getByText(/citation has no matching/)).toBeVisible()
  await button(page, 'Edit draft').click()
  await page.getByLabel('Edit draft').fill('After a short walk [1].')
  await button(page, 'Review').click()
  await expect(page.getByText(/citation has no matching/)).toHaveCount(0)
  await button(page, 'Go back').click()
  await expect(page.locator('.recall-excerpt').first()).toBeVisible()
})

test('creates a local study set on a narrow phone, keeping each source as a wiki link', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 600 })
  await start(page)
  const box = await ask(page)
  expect(await box.evaluate((e) => e.clientHeight >= e.scrollHeight - 1)).toBeTruthy()
  await page.getByLabel('Use passages for').selectOption('flashcards')
  const create = button(page, 'Create locally')
  await expect(create).toBeInViewport()
  expect((await create.boundingBox())!.height).toBeGreaterThanOrEqual(40)
  await create.click()
  await expect(page.locator('.ai-deck')).toBeVisible()
  await button(page, 'Save & study').click()
  await expect(page.locator('.study-view')).toBeVisible()
  await button(page, 'Edit study set').click()
  await expect(await raw(page)).toHaveValue(/mininote: flashcards/)
  expect((await source(page).inputValue()).match(/\[\[\//g)).toHaveLength(3)
})

test('a remote edit invalidates selected context until another lookup', async ({
  page,
  context,
}) => {
  await start(page)
  await ask(page)
  await page.getByLabel('Use passages for').selectOption('collect')
  const prepare = button(page, 'Review note')
  await expect(prepare).toBeEnabled()
  const other = await context.newPage()
  await start(other)
  await expect(title(other)).toHaveValue('Kyoto in spring')
  await write(other, 'Now take a different camera to Kyoto.')
  await saved(other)
  await page.bringToFront()
  await expect(prepare).toBeDisabled()
  await button(page, 'Search again to refresh passages').click()
  await expect(prepare).toBeEnabled()
  await prepare.click()
  await expect(page.locator('.cited-text')).toContainText('different camera')
  await page.locator('.ai-review .form input').fill('Our next trip')
  await button(page, 'Save note').click()
  await expect(title(page)).toHaveValue('Our next trip')
  await expect(body(page).or(source(page))).toBeVisible()
  await expect(await raw(page)).toHaveValue(/different camera/)
})
