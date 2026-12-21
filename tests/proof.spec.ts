import { test, expect, type Page } from '@playwright/test'
import { button, saved, source, start, write } from './helpers'

async function request(
  page: Page,
  initial: string,
  respond: (text: string) => string,
  rich = false,
) {
  const calls: string[] = []
  await page.route('https://api.openai.com/**', async (route) => {
    const body = route.request().postDataJSON()
    calls.push(JSON.stringify(body))
    const text = JSON.parse(body.input.split('Note or selected text as a JSON string: ').at(-1))
    await route.fulfill({ json: { output_text: respond(text) } })
  })
  await start(page)
  await write(page, initial)
  if (rich) {
    await page.keyboard.press('Control+Shift+e')
    await expect(page.locator('.paper .prose')).toBeVisible()
  }
  await page.keyboard.press('Control+j')
  await page.getByText('Fix grammar', { exact: true }).click()
  await page.locator('.ai-engine').click()
  await page.locator('.ai-settings select').first().selectOption('openai')
  await page.getByLabel('API key', { exact: true }).fill('only-for-this-test')
  await button(page, 'Use connection').click()
  expect(calls).toHaveLength(0)
  await button(page, 'Fix grammar').click()
  return calls
}
const original = [
  '---',
  'local: SecretHeader',
  '---',
  '',
  '## Writing',
  '',
  'We was here. They was there.',
  '',
  '> Take [[HiddenFolder/Schedule|time]] to look at $x+500$.',
  '',
  '%%LocalOnly%%',
  '',
  '~~~js',
  'const PRIVATE = 42',
  '~~~',
].join('\n')

test('a keyboard reviewer can keep one repeated word and inspect rendered and source drafts', async ({
  page,
}) => {
  const calls = await request(page, original, (text) => text.replaceAll('was', 'were'))
  const boxes = page.locator('.proof-list input')
  await expect(boxes).toHaveCount(2)
  expect(calls).toHaveLength(1)
  expect(calls[0]).not.toMatch(/SecretHeader|HiddenFolder|500\$|LocalOnly|PRIVATE =/)
  expect(calls[0]).toContain('⟦M1⟧')
  await button(page, 'Clear all').click()
  await expect(button(page, 'Apply changes')).toBeDisabled()
  await button(page, 'Select all').click()
  await boxes.first().focus()
  await page.keyboard.press('ArrowDown')
  await expect(boxes.last()).toBeFocused()
  await page.keyboard.press('Space')
  await expect(boxes.last()).not.toBeChecked()
  await button(page, 'Preview').click()
  const draft = page.locator('.draft-page')
  await expect(draft.locator('h4')).toHaveText('Writing')
  await expect(draft.locator('blockquote .draft-link')).toHaveText('time')
  await expect(draft.locator('.katex')).toBeVisible()
  await expect(draft).not.toContainText('LocalOnly')
  await expect(draft).toContainText('We were here. They was there.')
  const expected = original.replace('We was', 'We were')
  await button(page, 'Source').click()
  await expect(draft.locator('pre')).toHaveText(expected)
  await button(page, 'Edits').click()
  await expect(boxes.last()).not.toBeChecked()
  await expect(source(page)).toHaveValue(original)
  await button(page, 'Apply changes').click()
  await expect(source(page)).toHaveValue(expected)
  await saved(page)
  await page.reload()
  await expect(source(page)).toHaveValue(expected)
})

test('keyboard navigation follows a faraway correction without moving the caret or rewriting the note', async ({
  page,
}) => {
  const original = [
    'We was here.',
    ...Array.from({ length: 44 }, (_, i) => 'Page ' + (i + 1) + ' in the field journal.'),
    'They was there.',
  ].join('\n\n')
  await request(page, original, (text) => text.replaceAll('was', 'were'), true)
  const boxes = page.locator('.proof-list input')
  await expect(boxes).toHaveCount(2)
  await boxes.first().focus()
  await page.keyboard.press('ArrowDown')
  await expect(boxes.last()).toBeFocused()
  await expect(page.locator('.paper .prose p').last()).toBeInViewport()
  await page.keyboard.press('ArrowUp')
  await expect(page.locator('.paper .prose p').first()).toBeInViewport()
  await expect(page.locator('.paper .prose p').first()).toHaveText('We was here.')
})
test('missing markers never produce a partial replacement', async ({ page }) => {
  await request(page, original, (text) => text.replace('⟦M1⟧', '').replace('was', 'were'))
  await expect(page.locator('.ai-error')).toContainText('protected marker')
  await expect(page.locator('.proof-list')).toHaveCount(0)
  await expect(source(page)).toHaveValue(original)
})
test('generated markup is inert during review and requires explicit approval for syntax changes', async ({
  page,
}) => {
  const outbound: string[] = []
  await page.route('https://tracker.invalid/**', async (route) => {
    outbound.push(route.request().url())
    await route.abort()
  })
  await request(
    page,
    'A typo.',
    (text) =>
      text +
      '\n\n![Sky](https://tracker.invalid/image.png)\n\n[Here](https://tracker.invalid/)\n\n<img src="https://tracker.invalid/a.png">',
  )
  await button(page, 'Preview').click()
  const draft = page.locator('.draft-page')
  await expect(draft.locator('img,iframe,a,script')).toHaveCount(0)
  await expect(draft.locator('.draft-figure')).toHaveText('Sky')
  await expect(draft.locator('.draft-link')).toHaveText('Here')
  await expect(button(page, 'Apply changes')).toBeDisabled()
  await button(page, 'Edit draft').click()
  await page.getByLabel('Edit draft', { exact: true }).fill('No typo.')
  await button(page, 'Review').click()
  await expect(button(page, 'Apply changes')).toBeEnabled()
  await button(page, 'Apply changes').click()
  await expect(source(page)).toHaveValue('No typo.')
  expect(outbound).toEqual([])
})
