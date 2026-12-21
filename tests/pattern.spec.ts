import { test, expect, type Page } from '@playwright/test'
import { button, source, start, title, write, saved, body } from './helpers'

async function create(page: Page) {
  await page.keyboard.press('Control+p')
  const box = page.getByLabel('Search commands')
  await box.fill('draft a note')
  await box.press('Enter')
  await expect(page.getByLabel('AI instructions')).toBeVisible()
}

async function connection(page: Page, id = 'openai') {
  await button(page, 'Connect AI').click()
  if (id !== 'chat') {
    await page.getByRole('tab', { name: 'API key' }).click()
    await page.getByLabel('Provider', { exact: true }).selectOption(id)
  }
  if (id !== 'chat') await page.getByLabel('API key', { exact: true }).fill('model-test-only')
  await button(page, 'Use connection').click()
}
async function choose(page: Page, label: string) {
  await button(page, 'Use a template').click()
  const modal = page.getByRole('dialog', { name: 'Draft from a template' })
  await modal.locator('.pattern-index button').filter({ hasText: label }).click()
  await expect(modal.locator('.form-paper h3')).toHaveText(label)
}

test('fill a recipe from a selection, hold back a field, link the original and save a usable file', async ({
  page,
}) => {
  const requests: string[] = []
  await page.route('https://api.openai.com/**', (r) => {
    const data = r.request().postDataJSON()
    requests.push(data.input)
    return r.fulfill({
      json: {
        output_text: JSON.stringify({
          title: 'Lemon pasta',
          fields: {
            f1: '2',
            f3: '180 g spaghetti\n1 lemon',
            f4: 'Cook for 9 minutes.\nFold in the zest.',
          },
        }),
      },
    })
  })
  await start(page)
  const relevant = 'For two: 180 g spaghetti, one lemon. Boil for 9 minutes and add zest.'
  const sourceText = relevant + '\n\nHIDDEN_OTHER_PARAGRAPH'
  await write(page, sourceText)
  await source(page).focus()
  await source(page).evaluate(
    (el: HTMLTextAreaElement, len) => el.setSelectionRange(0, len),
    relevant.length,
  )
  await create(page)
  await expect(page.getByLabel('AI context')).toHaveValue('selection')
  await choose(page, 'Recipe')
  await page.getByLabel('Include Time needed').uncheck()
  await button(page, 'Use template').click()
  await page.locator('.context-preview summary').click()
  const preview = await page.locator('.context-preview pre').innerText()
  expect(preview).toContain(relevant)
  expect(preview).not.toMatch(/Time needed|HIDDEN_|Kyoto|Travel/)
  await connection(page)
  expect(requests).toEqual([])
  await button(page, 'Create a note').click()
  await expect(page.locator('.page-review')).toBeVisible()
  expect(requests).toEqual([preview])
  await expect(source(page)).toHaveValue(sourceText)
  await expect(page.locator('.generated-cover img')).toBeVisible()
  await expect(button(page, 'Link to Kyoto in spring')).toHaveAttribute('aria-pressed', 'false')
  await button(page, 'Link to Kyoto in spring').click()
  await page.getByLabel('Save to', { exact: true }).selectOption({ label: 'Travel' })
  await button(page, 'Source').click()
  const previewText = await page.locator('.draft-source').textContent()
  expect(previewText).toContain('[[/Travel/Kyoto in spring]]')
  await button(page, 'Fill one blank field by hand').click()
  const form = page.getByRole('dialog', { name: 'Edit template fields' })
  await expect(form.getByText('Kept private')).toBeVisible()
  await form.getByLabel('Time needed').fill('15 min')
  await button(page, 'Update draft').click()
  await expect(page.locator('.draft-source')).toContainText('Serves 2 · 15 min')
  expect(requests).toEqual([preview])
  await button(page, 'Edit fields').click()
  await form.getByLabel('Time needed').fill('discard me')
  await form.getByRole('button', { name: 'Cancel' }).click()
  await expect(page.locator('.draft-source')).toContainText('15 min')
  await button(page, 'Edit draft').click()
  const draft = page.getByLabel('Edit draft', { exact: true })
  await draft.fill((await draft.inputValue()).replace('1 lemon', '1 unwaxed lemon'))
  await button(page, 'Review').click()
  await button(page, 'Save note').click()
  await expect(title(page)).toHaveValue('Lemon pasta')
  await saved(page)
  await page.reload()
  await expect(title(page)).toHaveValue('Lemon pasta')
  await page.keyboard.press('Control+Shift+e')
  await expect(source(page)).toHaveValue(
    previewText!.replace('{{Time needed}}', '15 min').replace('1 lemon', '1 unwaxed lemon'),
  )
  await page.keyboard.press('Escape')
  await button(page, 'Note options').click()
  await button(page, 'Cook this recipe').click()
  await expect(page.locator('.recipe-prep')).toContainText('Serves 2 · 15 min')
  await expect(page.locator('.recipe-start')).toContainText('9 minutes')
})

test('personal templates never go to the provider as boilerplate and auto fields follow the actual name and folder', async ({
  page,
}) => {
  await start(page)
  await page.keyboard.press('Control+Shift+m')
  await button(page, 'Create template').click()
  await page.getByLabel('Template name').fill('PRIVATE_PLAN')
  const pattern =
    '## {{title}}\n\n{{folder}} · {{Author}}\n\nOnly for me: PRIVATE_TEXT\n\n## My reaction\n\n#reading'
  await page.getByLabel('Template content').fill(pattern)
  await button(page, 'Save template').click()
  await expect(title(page)).toHaveValue('PRIVATE_PLAN')
  const sent: string[] = []
  await page.route('https://api.openai.com/**', (r) => {
    sent.push(r.request().postDataJSON().input)
    return r.fulfill({
      json: {
        output_text: JSON.stringify({
          title: 'Ideas',
          fields: { f1: 'Calvino', f2: 'An invisible city.' },
        }),
      },
    })
  })
  await create(page)
  await choose(page, 'PRIVATE_PLAN')
  await button(page, 'Use template').click()
  await expect(page.getByLabel('AI context')).toHaveValue('none')
  await page.getByLabel('AI instructions').fill('Calvino. My reaction was about an invisible city.')
  await connection(page)
  await button(page, 'Create a note').click()
  await expect(page.locator('.draft-page')).toBeVisible()
  expect(sent).toHaveLength(1)
  expect(sent[0]).not.toMatch(/PRIVATE_|folder|Templates|reading/)
  expect(sent[0]).toContain('My reaction')
  await button(page, 'Source').click()
  await expect(page.locator('.draft-source')).toContainText('## Ideas 2')
  await page.getByLabel('Save to', { exact: true }).selectOption({ label: 'Study' })
  await page.getByLabel('Title', { exact: true }).fill('Dreams')
  await expect(page.locator('.draft-source')).toContainText('## Dreams')
  await expect(page.locator('.draft-source')).toContainText('Study · Calvino')
  await expect(page.locator('.draft-source')).toContainText('PRIVATE_TEXT')
  const predicted = await page.locator('.draft-source').textContent()
  await button(page, 'Save note').click()
  await expect(title(page)).toHaveValue('Dreams')
  if (!(await source(page).count())) await page.keyboard.press('Control+Shift+e')
  await expect(source(page)).toHaveValue(predicted!)
  await page.keyboard.press('Control+k')
  await page.getByLabel('Search notes').fill('PRIVATE_PLAN')
  await page.keyboard.press('Enter')
  await expect(title(page)).toHaveValue('PRIVATE_PLAN')
  if (!(await source(page).count())) await page.keyboard.press('Control+Shift+e')
  await expect(source(page)).toHaveValue(pattern)
})

test('check a manual reply, recover from malformed fields and leave the cover off on a phone', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 615 })
  await start(page)
  await create(page)
  await choose(page, 'Study sheet')
  await button(page, 'Templates').click()
  await page.locator('.pattern-index button').filter({ hasText: 'Study sheet' }).click()
  await button(page, 'Use template').click()
  await connection(page, 'chat')
  await button(page, 'Prepare prompt').click()
  const reply = page.getByLabel('Chat reply')
  await reply.fill('{"title":"Test","fields":{"f1":"wrong"}}')
  await button(page, 'Review reply').click()
  await expect(page.getByRole('alert')).toContainText('different fields')
  await reply.fill(
    '{"title":"New study page","fields":{"f1":"When?","f2":"Before sunrise.","f3":"A quiet canal."}}',
  )
  await button(page, 'Review reply').click()
  await button(page, 'Use template cover').click()
  await expect(page.locator('.generated-cover')).toHaveCount(0)
  await expect(page.locator('.draft-page')).toContainText('Before sunrise.')
  expect(await page.locator('.assistant').evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
  await button(page, 'Save note').click()
  await expect(title(page)).toHaveValue('New study page')
  await expect(body(page)).toContainText('A quiet canal.')
  await expect(page.locator('.note-cover')).toHaveCount(0)
})
