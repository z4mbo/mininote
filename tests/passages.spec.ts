import { test, expect, type Page } from '@playwright/test'
import { strToU8, zipSync } from 'fflate'
import { body, button, saved, source, start, title, write } from './helpers'

const lines = [
  ['Memories', 'Sleep helps the brain consolidate memories into long-term storage.'],
  ['Oxygen', 'Photosynthesis releases oxygen as a byproduct of splitting water molecules.'],
  ['Sunlight', 'Chlorophyll absorbs sunlight to power the chemical reactions of photosynthesis.'],
  ['Forgetting', 'Retrieval practice strengthens the connections between concepts in the brain.'],
  ['Hearing', 'The cochlea translates sound vibrations into electrical signals.'],
  ['Plants', 'The roots of a plant can absorb minerals as well as water.'],
  ['Balance', 'The vestibular system helps humans balance when changing direction.'],
]
async function command(p: Page, q = 'saved passages') {
  await p.keyboard.press('Control+p')
  const field = p.getByLabel('Search commands')
  await field.fill(q)
  await field.press('Enter')
}
async function prepare(p: Page) {
  await start(p)
  await command(p, 'backup')
  const files: Record<string, Uint8Array> = {}
  for (const [name, text] of lines) {
    const book =
      name === 'Sunlight' || name === 'Oxygen' || name === 'Plants'
        ? 'Plants and light'
        : 'The nervous system'
    const path = 'Private source/' + book
    const saved = files[path + '.md']
    files[path + '.md'] = strToU8(
      (saved ? new TextDecoder().decode(saved) : 'Do not forward.\n\n') +
        '## ' +
        name +
        '\n\n' +
        text +
        '\n\n',
    )
    files['Reading/' + name + '.md'] = strToU8(
      '> ' +
        text +
        '\n\n— [[/' +
        path +
        '#' +
        name +
        '|' +
        book +
        ']]\n\nPRIVATE_REFLECTION ' +
        name +
        ' café',
    )
  }
  await p.getByLabel('Select backup ZIP').setInputFiles({
    name: 'Books.zip',
    mimeType: 'application/zip',
    buffer: Buffer.from(zipSync(files)),
  })
  await expect(p.locator('dialog[open]')).toHaveCount(0)
  await expect(body(p)).toBeVisible()
}
const modal = (p: Page) => p.getByRole('dialog', { name: 'Saved passages' })
async function chooseTwo(p: Page) {
  await command(p)
  await modal(p).locator('.passage-row').filter({ hasText: 'Oxygen' }).click()
  await button(p, 'Select').click()
  await button(p, 'Include Reading/Sunlight.md').click()
  await expect(modal(p).getByText('2 selected', { exact: true }).first()).toBeVisible()
}
test('an imported quote resolves its exact source and supports search and keyboard browsing', async ({
  page,
}) => {
  await prepare(page)
  await page.keyboard.press('Control+Backslash')
  await button(page, 'More').click()
  await button(page, 'Saved passages').click()
  const filter = page.getByLabel('Filter by source')
  await filter.selectOption({ label: 'Private source/Plants and light.md' })
  const rows = modal(page).locator('.passage-row')
  await expect(rows).toHaveCount(3)
  const search = page.getByLabel('Search passages')
  await search.fill('cafe')
  await expect(rows).toHaveCount(3)
  await search.press('ArrowDown')
  await expect(rows.nth(1)).toHaveAttribute('aria-current', 'true')
  await search.fill('chlorophyll')
  await expect(rows).toHaveCount(1)
  await expect(modal(page).getByRole('blockquote')).toHaveText(lines[2][1])
  await button(page, 'Read in Plants and light · Sunlight').click()
  await expect(title(page)).toHaveValue('Plants and light')
  await expect(body(page)).toContainText(lines[2][1])
  await command(page)
  await modal(page).locator('.passage-row').filter({ hasText: 'Sunlight' }).click()
  await button(page, 'Open note').click()
  await expect(title(page)).toHaveValue('Sunlight')
  await expect(body(page)).toContainText('PRIVATE_REFLECTION')
})

test('multi-select on a phone builds a study set on this device with two citations', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await prepare(page)
  const external: string[] = []
  page.on('request', (req) => {
    if (req.url().startsWith('https:')) external.push(req.method())
  })
  await command(page)
  await expect(button(page, 'Open note')).toBeInViewport()
  await button(page, 'Browse').click()
  await modal(page).locator('.passage-row').filter({ hasText: 'Oxygen' }).click()
  await expect(modal(page).getByRole('blockquote')).toHaveText(lines[1][1])
  await button(page, 'Select').click()
  await button(page, 'Include Reading/Sunlight.md').click()
  await expect(modal(page).getByText('2 selected', { exact: true }).first()).toBeVisible()
  await button(page, 'Flashcards').click()
  await expect(page.locator('.recall-excerpt')).toHaveCount(2)
  await expect(page.getByLabel('Use passages for')).toHaveValue('flashcards')
  await expect(page.locator('.recall-results')).not.toContainText('PRIVATE_REFLECTION')
  await button(page, 'Create locally').click()
  await expect(page.locator('.ai-deck')).toBeVisible()
  await button(page, 'Save & study').click()
  await button(page, 'Edit study set').click()
  if (!(await source(page).count())) await page.keyboard.press('Control+Shift+e')
  await expect(source(page)).toHaveValue(/mininote: flashcards/)
  await expect(source(page)).toHaveValue(/\[\[\/Reading\/Oxygen/)
  await expect(source(page)).toHaveValue(/\[\[\/Reading\/Sunlight/)
  expect(external).toEqual([])
})

test('changes to the prompt keep the picked quotes and exclude the rest of each private note', async ({
  page,
}) => {
  const sent: string[] = []
  await page.route('https://api.openai.com/**', (r) => {
    sent.push(r.request().postDataJSON().input)
    return r.fulfill({ json: { output_text: 'Chlorophyll helps the plant capture light. [1]' } })
  })
  await prepare(page)
  await chooseTwo(page)
  await modal(page).getByRole('button', { name: 'Ask AI' }).click()
  const query = page.getByLabel('Ask your vault', { exact: true })
  await query.fill('Explain these two findings together.')
  await query.press('Enter')
  await expect(page.locator('.recall-excerpt')).toHaveCount(2)
  await button(page, 'Connect AI').click()
  await page.getByRole('tab', { name: 'API key' }).click()
  await page.getByLabel('Provider', { exact: true }).selectOption('openai')
  await page.getByLabel('API key', { exact: true }).fill('only-in-this-test')
  await button(page, 'Use connection').click()
  expect(sent).toHaveLength(0)
  await page.locator('.recall-base').getByRole('button', { name: 'Ask AI' }).click()
  await expect(page.locator('.cited-text')).toBeVisible()
  expect(sent).toHaveLength(1)
  expect(sent[0]).toContain('Explain these two findings together.')
  expect(sent[0]).toContain(lines[1][1])
  expect(sent[0]).toContain(lines[2][1])
  expect(sent[0]).not.toMatch(
    /PRIVATE_REFLECTION|Private source|Reading\/|Do not forward|cochlea|café|\.md/,
  )
})

test('a change from another tab blocks stale saved passages before review', async ({
  page,
  context,
}) => {
  await prepare(page)
  await chooseTwo(page)
  await modal(page).getByRole('button', { name: 'Quiz' }).click()
  const create = button(page, 'Create locally')
  await expect(create).toBeEnabled()
  const other = await context.newPage()
  await start(other)
  await command(other)
  await modal(other).locator('.passage-row').filter({ hasText: 'Oxygen' }).click()
  await button(other, 'Open note').click()
  await expect(title(other)).toHaveValue('Oxygen')
  await write(other, 'This is no longer a saved passage.')
  await saved(other)
  await page.bringToFront()
  await expect(create).toBeDisabled()
  await button(page, 'Reopen Saved passages to refresh').click()
  await expect(modal(page).locator('.passage-row')).toHaveCount(6)
})

test('refreshing the same selection uses updated excerpts without losing a personal question', async ({
  page,
  context,
}) => {
  await prepare(page)
  await chooseTwo(page)
  await modal(page).getByRole('button', { name: 'Ask AI' }).click()
  const query = page.getByLabel('Ask your vault', { exact: true })
  const instruction = 'Explain what these processes have in common.'
  await query.fill(instruction)
  const other = await context.newPage()
  await start(other)
  await command(other)
  await modal(other).locator('.passage-row').filter({ hasText: 'Oxygen' }).click()
  await button(other, 'Open note').click()
  await expect(title(other)).toHaveValue('Oxygen')
  if (!(await source(other).count())) await other.keyboard.press('Control+Shift+e')
  await source(other).fill(
    (await source(other).inputValue()).replace(
      'Photosynthesis releases oxygen',
      'Only this updated quote contains oxygen',
    ),
  )
  await saved(other)
  await page.bringToFront()
  await button(page, 'Reopen Saved passages to refresh').click()
  await expect(modal(page).locator('.passage-pick[aria-pressed=true]')).toHaveCount(2)
  await modal(page).getByRole('button', { name: 'Ask AI' }).click()
  await expect(query).toHaveValue(instruction)
  await expect(page.locator('.recall-results')).toContainText('Only this updated quote')
  await expect(button(page, 'Connect AI')).toBeEnabled()
})
