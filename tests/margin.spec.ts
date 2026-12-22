import { test, expect, type Page } from '@playwright/test'
import { body, button, command, newNote, start, title, write } from './helpers'

const assistant = (page: Page) => button(page, 'Assistant')
const field = (page: Page) => page.getByLabel('AI instructions')
const sparks = (page: Page) => page.locator('.sparks article')
const thread = (page: Page) => page.locator('.spark-thread')
const status = (page: Page) => page.locator('.assistant > [role=status]')
const lit = (page: Page, name: string) =>
  page.evaluate(
    (name) => [...(CSS.highlights.get(name) ?? [])].map((range) => String(range)),
    'mininote-' + name,
  )

async function open(page: Page, text?: string, rich = true) {
  await page.setViewportSize({ width: 1440, height: 900 })
  await start(page)
  // A page of its own, which no other note links to.
  if (text !== undefined) {
    await newNote(page, 'Loose leaf')
    await write(page, text)
    if (rich) await page.keyboard.press('Control+Shift+e')
    if (rich) await expect(body(page)).toBeVisible()
  }
  await assistant(page).click()
}

// No test here may reach a provider, whatever it presses. WebKit also asks
// about the worker's blob, which is local.
test.beforeEach(async ({ page }) => {
  await page.route(
    (url) => /^http/.test(url.protocol) && !['127.0.0.1', 'localhost'].includes(url.hostname),
    (route) => route.abort(),
  )
})

test('a remark marks its own words on the page, across lines, marks and links', async ({
  page,
}) => {
  await open(
    page,
    [
      'The steam rose. We carried *all* of it past [[Trips/Harbour]] and',
      'then back up to the [[Packing list|old house]] again.',
      '',
      '- [ ] tea',
      '- [ ] bread',
    ].join('\n'),
  )
  await expect(sparks(page)).toHaveCount(2)
  await expect(sparks(page).last()).toContainText(
    'We carried all of it past Harbour and then back up to the old house again.',
  )
  expect((await lit(page, 'spark'))[0]).toMatch(
    /^We carried all of it past .+ and\sthen back up .+ again\.$/,
  )
  expect(await lit(page, 'cited')).toEqual(['tea'])
})

test('the thread follows the words, keeps quiet while writing, and waits in source', async ({
  page,
}) => {
  await open(page)
  const line = thread(page).locator('path')
  await expect(thread(page)).toHaveCSS('opacity', '1')
  await expect(line).toHaveAttribute('d', /^M\d+ \d+H/)
  // Words that have gone by are tied to the edge they went under.
  const paper = page.locator('.document-scroll')
  await paper.evaluate((e) => e.scrollTo(0, e.scrollHeight))
  const edge = await paper.evaluate((e) => e.getBoundingClientRect().top)
  await expect(line).toHaveAttribute('d', new RegExp(`^M[\\d.]+ ${edge}Q`))
  await paper.evaluate((e) => e.scrollTo(0, 0))
  await expect(line).toHaveAttribute('d', /^M\d+ \d+H/)

  // Writing elsewhere moves the line without drawing it again.
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await body(page).locator('p').first().click()
  await page.evaluate(() => {
    const drawn = Element.prototype.animate
    Element.prototype.animate = function (...args) {
      if (this.closest('.spark-thread')) document.body.dataset.drawn = 'again'
      return drawn.apply(this, args)
    }
  })
  await page.keyboard.type('One more thing. ')
  await expect(sparks(page)).toHaveCount(3)
  await page.waitForTimeout(200)
  await expect(page.locator('body')).not.toHaveAttribute('data-drawn')
  await expect(thread(page)).toHaveCSS('opacity', '1')

  await page.keyboard.press('Control+Shift+e')
  await expect(thread(page)).toHaveCSS('opacity', '0')
  await page.keyboard.press('Control+Shift+e')
  await expect(thread(page)).toHaveCSS('opacity', '1')
  expect(await lit(page, 'cited')).toHaveLength(2)
})

test('the thread never crosses the words around it', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open(page)
  // The shared words fall in the middle of a line, over two lines, and in a
  // page so narrow that its margin is thinner than the bend.
  for (const [width, notes] of [
    [1440, false],
    [1280, true],
    [1100, false],
  ] as const) {
    await page.setViewportSize({ width, height: 800 })
    if (notes) await page.keyboard.press('Control+[')
    await expect(sparks(page).first()).toHaveClass('near')
    await expect(thread(page)).toHaveCSS('opacity', '1')
    await expect
      .poll(() =>
        page.evaluate(() => {
          const path = document.querySelector<SVGPathElement>('.spark-thread path')!
          const range = document.createRange()
          const letters: DOMRect[] = []
          const walk = document.createTreeWalker(
            document.querySelector('.paper .prose')!,
            NodeFilter.SHOW_TEXT,
          )
          while (walk.nextNode()) {
            range.selectNodeContents(walk.currentNode)
            letters.push(...range.getClientRects())
          }
          const length = path.getTotalLength()
          return Array.from({ length: 200 }, (_, i) =>
            path.getPointAtLength((length * i) / 199),
          ).filter(({ x, y }) =>
            letters.some((r) => x > r.left && x < r.right && y > r.top + 1 && y < r.bottom - 1),
          ).length
        }),
      )
      .toBe(0)
  }
})

test('a press beside the open commands closes them and does nothing else', async ({ page }) => {
  await open(page)
  await expect(thread(page)).toHaveCSS('opacity', '1')
  for (const name of ['Open', 'Link these notes']) {
    await field(page).fill('/')
    await expect(page.locator('.ai-commands')).toBeVisible()
    const box = (await button(page, name).boundingBox())!
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
    await expect(page.locator('.ai-commands')).toHaveCount(0)
    await expect(title(page)).toHaveValue('Kyoto in spring')
    await expect(page.getByRole('dialog')).toHaveCount(0)
  }
  // The next press is meant for the remark.
  await button(page, 'Open').click()
  await expect(title(page)).toHaveValue('Evening walk')
})

test('in source, a remark still finds words that carry marks', async ({ page }) => {
  await open(
    page,
    'A start.\n\n' +
      'A steady line.\n\n'.repeat(80) +
      'They kept *every* one of [[Packing list|the maps]].',
    false,
  )
  await page.getByTitle('Show on the page').first().click()
  await expect
    .poll(() => page.locator('.document-scroll').evaluate((e) => e.scrollTop))
    .toBeGreaterThan(600)
})

test('one remark is always at hand, and pointing at a plain one keeps the others marked', async ({
  page,
}) => {
  const long = Array(330).fill('word').join(' ') + '.\n\n'
  await open(page, long + 'This is the last line of the page.\n\n- [ ] Pack the bag')
  await expect(sparks(page)).toHaveCount(2)
  await sparks(page).last().hover() // it counts words, and cites none
  await expect(sparks(page).last()).toHaveClass('near')
  expect(await lit(page, 'cited')).toHaveLength(1)

  await page.keyboard.press('Control+Shift+e')
  await page.locator('.paper textarea.source').fill('This is the last line of the page.')
  await expect(sparks(page)).toHaveCount(1)
  await expect(sparks(page)).toHaveClass('near')
})

test('a remark goes once the notes are linked', async ({ page }) => {
  await open(page)
  await expect(sparks(page).first()).toContainText('Also in Evening walk')
  await button(page, 'Link these notes').click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Link notes' }).click()
  await dialog.getByRole('button', { name: 'Apply link' }).click()
  await dialog.getByRole('button', { name: 'Done' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.locator('.sparks')).not.toContainText('Evening walk')
})

test('a question from a remark never replaces what was typed, and undo removes it', async ({
  page,
}) => {
  await open(page)
  await field(page).fill('My own question')
  await button(page, 'Ask how to continue').click()
  await expect(field(page)).toHaveValue(/^My own question\n\nSuggest three ways .*”$/)
  await button(page, 'Ask how to continue').click()
  await expect(field(page)).toHaveValue(/^My own question\n\nSuggest three ways [^”]*”$/)
  await page.keyboard.press('ControlOrMeta+z')
  await page.keyboard.press('ControlOrMeta+z')
  await expect(field(page)).toHaveValue('My own question')
  await expect(field(page)).toBeFocused()
})

test('a slash takes a command with its instruction, and stops at an unknown one', async ({
  page,
}) => {
  await open(page)
  await expect(status(page)).toHaveText('')
  await field(page).pressSequentially('/')
  await expect(status(page)).toHaveText('6 commands. Enter for Ask your vault, arrows to browse.')
  await expect(thread(page)).toHaveCSS('opacity', '0')
  expect([...(await lit(page, 'spark')), ...(await lit(page, 'cited'))]).toEqual([])
  // Above a phone's keyboard the list still begins at its first row.
  const size = page.viewportSize()!
  await page.setViewportSize({ width: 390, height: 450 })
  await expect(page.locator('.ai-commands button').first()).toBeInViewport({ ratio: 1 })
  await page.setViewportSize(size)
  await field(page).pressSequentially('qiz')
  await expect(page.locator('.ai-commands')).toContainText('No command by that name.')
  await expect(status(page)).toContainText('No command by that name.')
  await page.keyboard.press('Enter')
  await expect(field(page)).toHaveValue('/qiz')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(button(page, 'Send')).toBeDisabled()

  // An input method's own Enter is not ours.
  await field(page).fill('/quiz about effects')
  await expect(page.locator('.ai-commands button')).toHaveCount(1)
  await field(page).dispatchEvent('keydown', { key: 'Enter', keyCode: 229 })
  await expect(field(page)).toHaveValue('/quiz about effects')
  await page.keyboard.press('Enter')
  await expect(page.locator('.ai-welcome h3')).toHaveText('Generate a quiz')
  await expect(field(page)).toHaveValue('about effects')
})

test('a draft waits for the panel to reopen, and Escape leaves a result one step at a time', async ({
  page,
}) => {
  await open(page)
  await field(page).fill('Where did we sit?')
  await page.keyboard.press('Escape')
  await expect(page.locator('.assistant')).toHaveCount(0)
  await assistant(page).click()
  await expect(field(page)).toHaveValue('Where did we sit?')
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('Where did we sit')
  await field(page).fill('')

  await command(page, 'Generate a quiz')
  await button(page, 'Create practice set').click()
  await expect(page.locator('.ai-deck')).toBeVisible()
  await expect(status(page)).toHaveText('Answer ready')
  await expect(page.locator('.ai-scroll')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.locator('.ai-deck')).toHaveCount(0)
  await expect(page.locator('.ai-welcome h3')).toHaveText('Generate a quiz')
  await page.keyboard.press('Escape')
  await expect(page.locator('.assistant')).toHaveCount(0)
})

test('words typed in one place of the assistant are never lost in another', async ({ page }) => {
  await start(page)
  const vault = page.getByLabel('Ask your vault', { exact: true })
  // A question for the vault comes back to the first page, with the caret.
  await page.keyboard.press('Control+Shift+j')
  await expect(vault).toBeFocused()
  await page.keyboard.type('Which camera')
  await page.keyboard.press('Escape')
  await expect(field(page)).toBeFocused()
  // Asking again opens the vault again.
  await page.keyboard.press('Control+Shift+j')
  await expect(vault).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(field(page)).toBeFocused()
  await page.keyboard.type(' did I pack?')
  await expect(field(page)).toHaveValue('Which camera did I pack?')

  // It waits while the vault has the field, and joins what follows it.
  await page.keyboard.press('Control+]')
  await expect(page.locator('.assistant')).toHaveCount(0)
  await page.keyboard.press('Control+Shift+j')
  await expect(vault).toHaveValue('')
  await vault.fill('And which film?')
  await page.keyboard.press('Control+]')
  await expect(page.locator('.assistant')).toHaveCount(0)
  await assistant(page).click()
  await expect(field(page)).toHaveValue('Which camera did I pack?\n\nAnd which film?')

  // So does an instruction, when its command is left again.
  await field(page).fill('')
  await command(page, 'Create a note')
  await field(page).fill('Write a note about the canal')
  await button(page, 'All commands').click()
  await expect(field(page)).toHaveValue('Write a note about the canal')
  await expect(field(page)).toBeFocused()
  await expect(sparks(page)).toHaveCount(3)
})

test('the assistant opened again at once attaches the note, not a lost selection', async ({
  page,
}) => {
  await open(page)
  await page.keyboard.press('Control+]')
  await body(page).locator('p').first().dblclick()
  await page.keyboard.press('Control+]')
  await expect(page.getByLabel('AI context')).toHaveValue('selection')
  await page.keyboard.press('Control+]')
  await page.keyboard.press('End')
  await page.keyboard.press('Control+]')
  await expect(page.getByLabel('AI context')).toHaveValue('note')
  await expect(field(page)).toBeFocused()
})

test('an empty note keeps the caret, and a command without a connection offers one', async ({
  page,
}) => {
  await open(page, '')
  await expect(sparks(page)).toContainText('To begin, on the page')
  await expect(field(page)).not.toBeFocused()
  await field(page).fill('Who was there?')
  await expect(page.locator('.ai-foot')).toContainText('Your words stay here until you do.')
  await field(page).fill('/create')
  await page.keyboard.press('Enter')
  await button(page, 'Choose AI connection').click()
  await expect(page.getByRole('dialog', { name: 'AI connection' })).toBeVisible()
})

test('Stop puts the caret back in the question, which can be asked again', async ({ page }) => {
  // The provider never answers, and nothing leaves this machine.
  let asked = 0
  await page.route(
    (url) => /^http/.test(url.protocol) && !['127.0.0.1', 'localhost'].includes(url.hostname),
    () => void asked++,
  )
  await open(page)
  await button(page, 'AI connection').click()
  await page.getByRole('tab', { name: 'API keys', exact: true }).click()
  await page.getByLabel('API key', { exact: true }).fill('test-only')
  await button(page, 'Use connection').click()
  for (const how of ['Enter', 'click']) {
    await field(page).fill('Where should I start?')
    await page.keyboard.press('Enter')
    const stop = button(page, 'Stop')
    await expect(stop).toBeVisible()
    await expect.poll(() => asked).toBeGreaterThan(0)
    if (how === 'click') await stop.click()
    else await stop.press('Enter')
    await expect(stop).toBeHidden()
    await expect(field(page)).toBeFocused()
    asked = 0
  }
})

for (const [width, height, tied] of [
  [390, 664, false],
  [360, 640, false],
  [375, 553, false],
  [844, 390, false],
  // The words shared with another note slide off here. Another remark's stay.
  [768, 1024, true],
  [820, 1180, true],
] as const)
  test(`the first remark is ${tied ? 'tied to its words' : 'loose from words out of sight'} at ${width}x${height}`, async ({
    browser,
    baseURL,
  }) => {
    const context = await browser.newContext({
      baseURL,
      viewport: { width, height },
      hasTouch: true,
      reducedMotion: 'reduce',
      serviceWorkers: 'block',
    })
    const page = await context.newPage()
    await start(page)
    await assistant(page).tap()
    await expect(sparks(page).nth(width === 768 ? 2 : 0)).toHaveClass('near')
    if (!tied) await page.waitForTimeout(600)
    await expect(thread(page)).toHaveCSS('opacity', tied ? '1' : '0')
    if (tied) {
      const tie = await thread(page)
        .locator('path')
        .evaluate((path: SVGPathElement) => {
          const { x, y } = path.getPointAtLength(0)
          const paper = document.querySelector('.document-scroll')!.getBoundingClientRect()
          return y >= 8 && y <= innerHeight - 8 && x > 0 && x < paper.right
        })
      expect(tie).toBe(true)
    }
    // Every control has room for a finger, on one line.
    const tops = new Set<number>()
    for (const name of ['Attach notes', 'Commands', 'Send']) {
      const box = (await button(page, name).boundingBox())!
      expect([box.width, box.height].map(Math.round)).toEqual([44, 44])
      tops.add(Math.round(box.y))
    }
    expect(tops.size).toBe(1)
    await context.close()
  })

test('an old thread lets go and is gone, and without motion there is none', async ({ page }) => {
  await open(page)
  await expect(thread(page)).toHaveCSS('opacity', '1')
  await page.evaluate(() => {
    const seen = ((globalThis as unknown as { old: number[] }).old = [] as number[])
    new MutationObserver(() => seen.push(document.querySelectorAll('.last-thread').length)).observe(
      document.body,
      { childList: true },
    )
  })
  const old = () => page.evaluate(() => (globalThis as unknown as { old: number[] }).old)
  const line = thread(page).locator('path')
  const next = async (i: number) => {
    const before = await line.getAttribute('d')
    await sparks(page).nth(i).hover()
    await expect(line).not.toHaveAttribute('d', before!)
  }
  await next(1)
  await next(2)
  expect(await old()).toEqual([])
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await next(1)
  await expect.poll(old).toContain(1)
  await expect(page.locator('.last-thread')).toHaveCount(0)
  await expect(thread(page)).toHaveCSS('opacity', '1')
})
