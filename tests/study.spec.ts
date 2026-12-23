import { test, expect, type Page } from '@playwright/test'
import { button, source, title, newNote, settled, start, write, saved } from './helpers'

async function study(page: Page) {
  await page.keyboard.press('Control+Shift+l')
  await expect(page.locator('.study-library')).toBeVisible()
}
const quiz = (page: Page) =>
  page.locator('.deck-name strong').filter({ hasText: 'Kyoto in spring · Quiz' })
const practice = async (page: Page) => {
  await start(page)
  await study(page)
  await quiz(page).click()
  await expect(page.locator('.quiz-step')).toBeVisible()
}

test('retries a missed answer after reload and turns only mistakes into linked Markdown', async ({
  page,
}) => {
  await practice(page)
  await page.keyboard.press('a')
  await expect(page.locator('.explanation')).toContainText('Not quite.')
  await page.keyboard.press('Enter')
  await expect(page.locator('.quiz-step h2')).toContainText('walking')
  await page.keyboard.press('3')
  await expect(page.locator('.explanation')).toContainText('Correct.')
  await button(page, 'Next').click()
  await page.keyboard.press('a')
  await button(page, 'See result').click()
  await expect(page.locator('.study-finish h1')).toHaveText('2 of 3 correct')
  await button(page, 'Done').click()
  const row = page.locator('.deck-row').filter({ hasText: 'Kyoto in spring · Quiz' })
  await expect(row).toContainText('1 to revisit')
  await page.keyboard.press('Escape')
  await saved(page)
  await page.reload()
  await expect(title(page)).toBeVisible()
  await study(page)
  await expect(row).toContainText('2 correct')
  await row.getByRole('button', { name: /Retry missed/ }).click()
  await expect(page.locator('.practice-label')).toContainText('1 / 1')
  await page.locator('.choice').first().click()
  await button(page, 'See result').click()
  await button(page, 'Make flashcards from mistakes').click()
  await expect(page.locator('.study-card')).toContainText('first stop')
  await page.keyboard.press('Space')
  await expect(page.locator('.score-row')).toBeVisible()
  await page.keyboard.press('3')
  await expect(page.locator('.study-finish h1')).toHaveText('Session complete')
  await button(page, 'Edit study set').click()
  await expect(title(page)).toHaveValue('Kyoto in spring · Review')
  if (!(await source(page).count())) await page.keyboard.press('Control+Shift+e')
  await expect(source(page)).toHaveValue(/From \[\[\/Study\/Kyoto in spring · Quiz\]\]/)
  await expect(source(page)).toHaveValue(/Fushimi Inari — The checklist/)
  await expect(source(page)).not.toHaveValue(/film goes/)
})

test('links the answer to an in-place source and requires explicit AI consent', async ({
  page,
}) => {
  const requests: { input: string; store: boolean }[] = []
  await page.route('https://api.openai.com/**', async (route) => {
    const req = route.request()
    expect(req.headers().authorization).toBe('Bearer model-test-only')
    requests.push(req.postDataJSON())
    await route.fulfill({
      json: { output_text: 'First, take the train. Then walk along the canal.' },
    })
  })
  await practice(page)
  await page.locator('.choice').first().click()
  await page.locator('.study-source').click()
  await expect(page.locator('.reading-content mark')).toContainText('first train')
  await page.keyboard.press('Escape')
  await expect(page.locator('.choice.wrong')).toHaveCount(1)
  await page.locator('.study-explain').click()
  const include = page.getByLabel('Include passage')
  await expect(include).not.toBeChecked()
  await button(page, 'Connect AI').click()
  await page.getByRole('tab', { name: 'API key' }).click()
  await page.getByLabel('API key', { exact: true }).fill('model-test-only')
  await button(page, 'Use connection').click()
  await expect(page.locator('.study-help')).toBeVisible()
  expect(requests).toEqual([])
  await button(page, 'Ask AI').click()
  await expect(page.locator('.help-reply p')).toContainText('First, take')
  expect(requests).toHaveLength(1)
  expect(requests[0].store).toBe(false)
  expect(requests[0].input).toContain('Hōnen-in')
  expect(requests[0].input).not.toContain('Catch the first train')
  await button(page, 'Ask again').click()
  await include.check()
  await button(page, 'Memorize').click()
  await button(page, 'Ask AI').click()
  await expect(page.locator('.help-reply')).toContainText('Memory aid')
  expect(requests).toHaveLength(2)
  expect(requests[1].input).toContain('mnemonic')
  expect(requests[1].input).toContain('Catch the first train')
  expect(requests[1].input).not.toMatch(/Portra|Kyoto in spring|Travel\/|five minutes/i)
  await button(page, 'Save linked note').click()
  await expect(page.locator('.help-reply')).toContainText('Saved in Study')
  await page.keyboard.press('Escape')
  await button(page, 'Next').click()
  await expect(page.locator('.quiz-step h2')).toContainText('walking')
  await page.keyboard.press('Escape')
  await expect(title(page)).toHaveValue(/first stop.*Study note/)
  if (!(await source(page).count())) await page.keyboard.press('Control+Shift+e')
  await expect(source(page)).toHaveValue(
    /From \[\[\/Study\/Kyoto in spring · Quiz\]\] · \[\[\/Travel\/Kyoto in spring\]\]/,
  )
  await expect(source(page)).toHaveValue(/## Memory aid/)
})

test('rotates through due sets, renders math on cards, and grades by swiping', async ({ page }) => {
  await start(page)
  await newNote(page, 'Algebra')
  await write(
    page,
    '---\nmininote: flashcards\n---\n\n## Simplify $x+x$\n\n$2x$\n\n## A price?\n\n$5 and $10\n',
  )
  await page.setViewportSize({ width: 390, height: 810 })
  await study(page)
  await button(page, 'Review 7 cards').click()
  const card = page.locator('.study-card')
  await expect(card).toContainText('Simplify')
  await expect(card.locator('.katex')).toHaveCount(2)
  await page.keyboard.press('Space')
  await expect(page.locator('.score-row')).toBeVisible()
  const box = (await card.boundingBox())!
  const x = box.x + box.width * 0.36,
    y = box.y + box.height * 0.5
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 110, y + 2, { steps: 10 })
  await expect(card).toHaveAttribute('data-direction', 'good')
  await page.mouse.up()
  await expect(card).toContainText('good morning')
  await page.keyboard.press('Space')
  await page.keyboard.press('4')
  await expect(card).toContainText('A price?')
  await expect(card.locator('.katex')).toHaveCount(0)
  await button(page, 'Study').click()
  await button(page, 'Review schedule').click()
  await expect(page.locator('.study-week li')).toHaveCount(7)
  await expect(button(page, 'Review 5 cards')).toBeVisible()
  await button(page, 'Find a set').click()
  const search = page.getByLabel('Search sets')
  await search.fill('Simplify')
  await expect(page.locator('.deck-row')).toHaveCount(1)
  await expect(page.locator('.deck-row')).toContainText('1 due')
  await search.press('Escape')
  await expect(page.locator('.deck-row')).toHaveCount(3)
})

test('writes a deck by hand and restores scheduled cards after reloading the app', async ({
  page,
}) => {
  await start(page)
  await study(page)
  await button(page, 'New set').click()
  const dialog = page.getByRole('dialog')
  await dialog.getByPlaceholder('Set name').fill('Language practice')
  await dialog.getByLabel('Question 1').fill('One?')
  await dialog.getByLabel('Answer 1').fill('Uno')
  await button(page, 'Add card').click()
  await expect(dialog.getByLabel('Question 2')).toBeFocused()
  await dialog.getByLabel('Question 2').fill('Two?')
  await dialog.getByLabel('Answer 2').fill('Due')
  await button(page, 'Save set').click()
  await expect(page.locator('.study-card')).toContainText('One?')
  await page.keyboard.press('Space')
  await page.keyboard.press('3')
  await expect(page.locator('.study-card')).toContainText('Two?')
  await page.keyboard.press('Escape')
  await saved(page)
  await page.reload()
  await expect(title(page)).toHaveValue('Language practice')
  await study(page)
  const row = page.locator('.deck-row').filter({ hasText: 'Language practice' })
  await expect(row).toContainText('2 cards, 1 due')
  await row.locator('strong').click()
  await expect(page.locator('.study-card')).toContainText('Two?')
})

test('the library opens on its heading and a tab stays under the pointer', async ({ page }) => {
  await start(page)
  await study(page)
  await expect(page.getByRole('heading', { name: 'Study', level: 1 })).toBeFocused()
  const tab = button(page, 'Quizzes')
  await settled(page)
  const before = await tab.boundingBox()
  await tab.click()
  await expect(page.locator('.deck-row')).toHaveCount(1)
  expect(await tab.boundingBox()).toEqual(before)
  await page.locator('.deck-row').click()
  await expect(page.locator('.quiz-step')).toBeVisible()
  await button(page, 'Study').click()
  await expect(page.getByRole('heading', { name: 'Study', level: 1 })).toBeFocused()
})

test('a quoted phrase keeps to one line on a card, and to its own spaces in the file', async ({
  page,
}) => {
  await start(page)
  await newNote(page, 'Two phrases')
  await write(
    page,
    '---\nmininote: flashcards\n---\n\n## Say “good morning” for $x$ and “good night”\nTwo greetings\n',
  )
  await saved(page)
  await button(page, 'Practice flashcards').click()
  const front = page.locator('.card-front, .card-face').first()
  await expect(front).toContainText('good night')
  expect(await front.evaluate((face) => face.textContent)).toMatch(
    /“good\u00a0morning”.*“good\u00a0night”/s,
  )
  await page.keyboard.press('Escape')
  await expect(source(page)).toHaveValue(/“good morning”/)
})

test('a finger on the library moves the sheet, since nothing in it goes sideways', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 780 })
  await start(page)
  await study(page)
  const sheet = page.locator('.study-view')
  await page.getByRole('heading', { name: 'Study', level: 1 }).evaluate(async (heading) => {
    const send = (target: Element, type: string, clientX: number) =>
      target.dispatchEvent(
        new PointerEvent(type, {
          pointerId: 7,
          pointerType: 'touch',
          isPrimary: true,
          bubbles: true,
          cancelable: true,
          clientX,
          clientY: 300,
        }),
      )
    send(heading, 'pointerdown', 60)
    for (let x = 70; x <= 300; x += 10) {
      send(document.querySelector('.workspace')!, 'pointermove', x)
      await new Promise((done) => requestAnimationFrame(done))
    }
    send(document.querySelector('.workspace')!, 'pointerup', 300)
  })
  await expect.poll(async () => (await sheet.boundingBox())!.x).toBeGreaterThan(200)
  await expect(button(page, 'Notes')).toHaveAttribute('aria-expanded', 'true')
})

test('an answer never slips from under a pointer on its edge', async ({ page }) => {
  await practice(page)
  const still = async (target: ReturnType<Page['locator']>) => {
    const box = (await target.boundingBox())!
    for (const [x, y] of [
      [box.x + 0.6, box.y + box.height / 2],
      [box.x + box.width / 2, box.y + box.height - 0.6],
    ]) {
      await page.mouse.move(x, y)
      const spots = await target.evaluate(async (el) => {
        const seen = new Set<string>()
        for (let i = 0; i < 12; i++) {
          await new Promise((done) => requestAnimationFrame(done))
          const { x, y } = el.getBoundingClientRect()
          seen.add(x + ' ' + y)
        }
        return [...seen]
      })
      expect(spots).toHaveLength(1)
    }
  }
  await still(page.locator('.choice').first())
  await button(page, 'Study').click()
  await button(page, 'Review 5 cards').click()
  await page.keyboard.press('Space')
  await still(page.locator('.score-row button').first())
})

test('a graded card goes on its way without its keys, its place or the next answer', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await start(page)
  await study(page)
  await button(page, 'Review 5 cards').click()
  await page.keyboard.press('Space')
  await expect(page.locator('.score-row')).toBeVisible()
  const seen = await page.evaluate(async () => {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: '1', bubbles: true }))
    await new Promise((done) => requestAnimationFrame(done))
    const old = document.querySelector<HTMLElement>('.graded')!
    return [old.inert, old.textContent!.includes('Answer'), old.textContent!.includes('Question')]
  })
  expect(seen).toEqual([true, true, false])
  await expect(page.locator('.graded')).toHaveCount(0)
  await expect(page.locator('.study-card')).toHaveCount(1)
  await expect(page.locator('.practice-label')).toContainText('2 / 5')
  await expect(page.locator('.study-stage')).toBeFocused()
})
