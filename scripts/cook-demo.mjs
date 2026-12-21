import { pasta } from '../src/landing/pasta.ts'
export async function makeRecipe(page) {
  await page.keyboard.press('Control+p')
  const box = page.getByLabel('Search commands')
  await box.fill('new recipe')
  await box.press('Enter')
  await page.getByLabel('New note title').fill('Spaghetti al limone')
  await page.getByLabel('Servings', { exact: true }).fill('2')
  await page.getByLabel('Time needed', { exact: true }).fill('15 min')
  await page.getByRole('button', { name: 'Create note', exact: true }).click()
  await page.waitForFunction(() =>
    document.querySelector('[aria-label="Note title"]')?.value?.startsWith('Spaghetti al limone'),
  )
  await page.locator('.paper .prose').waitFor()
  await page.keyboard.press('Control+Shift+e')
  await page.locator('textarea.source').fill(pasta)
  await page.keyboard.press('Control+Shift+e')
  await page.locator('.paper .prose').waitFor()
  await page.keyboard.press('Escape')
  await page.getByLabel('Note options').click()
}
export async function showCook(page, name, width) {
  page.setDefaultTimeout(4800)
  await makeRecipe(page)
  if (name === 'cookMenu') return
  await page.getByRole('button', { name: 'Cook this recipe' }).click()
  await page.locator('.recipe-prep').waitFor()
  for (let i = 0; i < 3; i++) await page.locator('.prep-checks label').nth(i).click()
  if (width <= 760 && !name.startsWith('cookPrep'))
    await page.getByRole('button', { name: 'Start cooking' }).click()
  if (name === 'cookTimerPhone' || name === 'cookDark') await page.locator('.recipe-start').click()
  if (name === 'cookFinish') {
    await page.keyboard.press('End')
    await page.keyboard.press('ArrowRight')
  }
  if (
    name === 'cookStepPhone' ||
    name === 'cookDark' ||
    name === 'cookTablet' ||
    name === 'cookPrepTimerPhone'
  )
    await page.keyboard.press('ArrowRight')
  await page.mouse.move(1, 1)
  await page.evaluate(() => document.fonts.ready)
}
