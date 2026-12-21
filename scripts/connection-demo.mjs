export async function showConnection(page, name) {
  await page.getByRole('button', { name: 'AI connection', exact: true }).click()
  if (name.includes('Key')) {
    await page.getByRole('tab', { name: 'API key' }).click()
    await page
      .getByLabel('Provider', { exact: true })
      .selectOption(name.endsWith('Dark') ? 'anthropic' : 'openai')
  } else if (name.includes('Local') || name.includes('Browser')) {
    await page.getByRole('tab', { name: 'On device' }).click()
    if (name.includes('Browser')) await page.getByLabel('Local model').selectOption('device')
  } else if (name.includes('Chat')) {
    await page.getByLabel('Chat app', { exact: true }).selectOption('Claude')
    if (name.includes('Send')) {
      await page.getByRole('button', { name: 'Use connection' }).click()
      await page
        .getByLabel('AI instructions')
        .fill('Can you sketch a 3-day photo walk from my notes?')
      await page.getByRole('button', { name: 'Send', exact: true }).click()
      await page.getByLabel('Chat reply').waitFor()
    }
  }
}
