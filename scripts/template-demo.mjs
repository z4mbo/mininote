export async function showForm(page, name, width) {
  page.setDefaultTimeout(5200)
  const button = (n) => page.getByRole('button', { name: n, exact: true })
  await page.route('https://api.openai.com/**', (r) =>
    r.fulfill({
      json: {
        output_text: JSON.stringify({
          title: 'What makes a quiet photograph?',
          fields: name.includes('Fields')
            ? {
                f1: 'When is the canal quietest?',
                f3: 'Wait for a single person to cross the bridge.',
              }
            : {
                f1: 'When is the best time to photograph the canal in Kyoto?',
                f2: 'Go before sunrise. The water is still, and there are fewer people crossing the bridges.',
                f3: 'Frame the path and its reflection together. Wait for one person to cross the bridge.',
              },
        }),
      },
    }),
  )
  await page.keyboard.press('Control+p')
  const box = page.getByLabel('Search commands')
  await box.fill('draft a note')
  await box.press('Enter')
  await page.getByLabel('AI instructions').fill('Make a study sheet about taking pictures at dawn.')
  await page.locator('.ai-engine').click()
  await page.locator('.ai-settings select').first().selectOption('openai')
  await page.getByLabel('API key', { exact: true }).fill('model-test-only')
  await button('Use connection').click()
  await button('Use a template').click()
  const modal = page.locator('.template-choice')
  await modal.waitFor()
  if (name === 'aiFormListPhone') return
  await modal
    .locator('.pattern-index button')
    .filter({ hasText: name === 'aiFormRecipeDark' ? 'Recipe' : 'Study sheet' })
    .click()
  if (name.includes('Fields')) {
    await page.getByLabel('Include Explain it from memory').uncheck()
    await button('Use template').click()
    await button('Create a note').click()
    await button('Fill one blank field by hand').click()
    await page
      .getByLabel('Explain it from memory', { exact: true })
      .fill('Go before sunrise. Stay a while and listen.')
  }
  if (name.includes('Chosen') || name.includes('Review') || name.includes('Request')) {
    await button('Use template').click()
    if (name.includes('Review')) {
      await button('Create a note').click()
      await page.locator('.ai-review .draft-page').waitFor()
      await page.locator('.ai-directory select').selectOption({ label: 'Study' })
      await page.locator('.draft-ref').click()
    }
    if (name.includes('Request')) await page.locator('.context-preview summary').click()
  }
  await page.mouse.move(width - 7, 1)
  await page.evaluate(() => document.fonts.ready)
}
