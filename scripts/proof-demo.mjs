// Use a disposable page, a synthetic letter and a deterministic response.
// No provider or paid account is involved in the screenshot or axe checks.
export async function showProof(page, name) {
  const button = (name) => page.getByRole('button', { name, exact: true })
  await page.route('https://api.openai.com/**', async (route) => {
    const prompt = route.request().postDataJSON().input
    const excerpt = JSON.parse(prompt.split('Note or selected text as a JSON string: ').at(-1))
    await route.fulfill({
      json: {
        output_text: excerpt
          .replace('streets was', 'streets were')
          .replace('a orange', 'an orange')
          .replace('seperate', 'separate')
          .replace('its reflection', 'its own reflection'),
      },
    })
  })
  await page.keyboard.press('Control+Shift+e')
  const src = page.locator('.paper textarea.source')
  await src.fill(
    'The streets was still wet when we left the station. A woman in a orange coat crossed the empty road.\n\n## Beside the canal\n\nI tried to seperate the trees from their shadows in the water. A heron stepped carefully through its reflection.\n\n> Some mornings feel borrowed.\n\nI’ll keep a frame for [[Travel photography]] before we leave.\n\n#kyoto',
  )
  await page.keyboard.press('Control+Shift+e')
  await page.locator('.prose').waitFor()
  await page.keyboard.press('Control+j')
  await button('Commands').click()
  await page.getByText('Fix grammar', { exact: true }).click()
  await page.locator('.ai-engine').click()
  await page.getByRole('tab', { name: 'API key' }).click()
  await page.getByLabel('API key', { exact: true }).fill('model-test-only')
  await button('Use connection').click()
  if (name === 'proofRequest') {
    await page.locator('.context-preview summary').click()
    return
  }
  await button('Fix grammar').click()
  await page.locator('.proof-list').waitFor({ timeout: 5000 })
  await page.locator('.proof-list input').last().uncheck()
  await page.locator('.proof-list label').nth(2).hover()
  if (name.startsWith('proofPreview')) await button('Preview').click()
}
