// This compares what is painted before and after a state changes, within the same run. There are no
// stored pictures, and it does not ask how an indicator is made: an outline, a border, a fill, a
// line or the browser's own control all count, as long as they contrast 3:1 with what was there.
import { test, expect, type Locator, type Page } from '@playwright/test'
import sharp from 'sharp'
import { pasta } from '../src/landing/pasta'
import { body, button, command, newNote, start, write } from './helpers'

test.skip(
  ({ browserName }) => browserName !== 'chromium',
  'Only the forced palette of Chromium has been checked by eye',
)

const forced = [
  { name: 'light forced colors', forcedColors: 'active', colorScheme: 'light' },
  { name: 'dark forced colors', forcedColors: 'active', colorScheme: 'dark' },
] as const
const everyday = { name: 'ordinary colors', forcedColors: 'none', colorScheme: 'light' } as const
const looks = [...forced, everyday]
type Look = (typeof looks)[number]

// About a 2px line under a 20px button. A ring round the smallest checkbox has more.
const line = 40

// No test here may reach a provider, whatever it presses.
test.beforeEach(async ({ page }) => {
  await page.route(
    (url) => /^http/.test(url.protocol) && !['127.0.0.1', 'localhost'].includes(url.hostname),
    (route) => route.abort(),
  )
})

// The pixels of one control and some room around it, once for every look.
async function paint(
  page: Page,
  target: Locator,
  room: number,
  wanted: readonly Look[],
  style?: string,
) {
  const shots: Buffer[] = []
  for (const { name, ...media } of wanted) {
    await page.emulateMedia(media)
    expect(
      await page.evaluate(() => matchMedia('(forced-colors: active)').matches),
      name + ' in effect',
    ).toBe(media.forcedColors === 'active')
    await target.scrollIntoViewIfNeeded()
    const box = (await target.boundingBox())!
    const clip = {
      x: Math.round(box.x) - room,
      y: Math.round(box.y) - room,
      width: Math.round(box.width) + 2 * room,
      height: Math.round(box.height) + 2 * room,
    }
    shots.push(
      await sharp(await page.screenshot({ clip, style }))
        .removeAlpha()
        .raw()
        .toBuffer(),
    )
  }
  return shots
}

function luminance(pixels: Buffer, at: number) {
  const [r, g, b] = [...pixels.subarray(at, at + 3)].map((byte) => {
    const value = byte / 255
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
// How many pixels contrast 3:1 with another picture, or with the surface in the first corner.
function contrasting(pixels: Buffer, other = pixels.subarray(0, 3)) {
  let count = 0
  for (let at = 0; at < pixels.length; at += 3) {
    const a = luminance(pixels, at)
    const b = luminance(other, at % other.length)
    if ((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) >= 3) count++
  }
  return count
}

async function tickShows(page: Page, box: Locator) {
  await box.uncheck()
  const empty = await paint(page, box, 2, looks)
  const middle = await paint(page, box, -7, looks)
  await box.check()
  const ticked = await paint(page, box, 2, looks)
  looks.forEach(({ name }, i) => {
    expect.soft(contrasting(middle[i]), 'an empty box is empty in ' + name).toBe(0)
    // A bare 12px tick is only a dozen pixels.
    expect.soft(contrasting(ticked[i], empty[i]), 'a tick shows in ' + name).toBeGreaterThan(5)
  })
}

async function focusShows(page: Page, control: Locator, wanted: readonly Look[]) {
  // Arrives with Tab, as a press of the mouse may rightly show no ring.
  await control.focus()
  await page.keyboard.press('Shift+Tab')
  await expect(control).not.toBeFocused()
  await page.keyboard.press('Tab')
  await expect(control).toBeFocused()
  const focused = await paint(page, control, 12, wanted)
  await control.blur()
  const left = await paint(page, control, 12, wanted)
  wanted.forEach(({ name }, i) =>
    expect.soft(contrasting(focused[i], left[i]), 'focus shows in ' + name).toBeGreaterThan(line),
  )
}

// Counts marks instead of comparing places, as a menu may move while its state changes.
async function choiceShows(page: Page, choice: Locator, choose: () => Promise<void>, room = 2) {
  const before = await paint(page, choice, room, forced)
  await choose()
  const after = await paint(page, choice, room, forced)
  forced.forEach(({ name }, i) =>
    expect
      .soft(contrasting(after[i]) - contrasting(before[i]), 'the choice shows in ' + name)
      .toBeGreaterThan(line),
  )
}

async function run(page: Page, name: string) {
  await page.keyboard.press('Control+p')
  const box = page.getByLabel('Search commands')
  await box.fill(name)
  await box.press('Enter')
}

test('a template field shows whether it is included', async ({ page }) => {
  await start(page)
  await run(page, 'draft a note')
  await button(page, 'Use a template').click()
  await page
    .getByRole('group', { name: 'Available templates' })
    .getByRole('button')
    .filter({ hasText: 'Study sheet' })
    .click()
  await tickShows(page, page.getByRole('checkbox', { name: 'Include A worked example' }))
})

test('an ingredient shows whether it is ready', async ({ page }) => {
  await start(page)
  await write(page, pasta)
  await run(page, 'cook this')
  await tickShows(page, page.getByRole('checkbox', { name: '180 g spaghetti' }))
})

test('a task in a note shows whether it is done', async ({ page }) => {
  await start(page)
  await newNote(page, 'Errands')
  await write(page, '- [ ] Buy film\n- [ ] Post the letter')
  await page.keyboard.press('Control+Shift+e')
  await tickShows(page, body(page).getByRole('checkbox').first())
})

test('study help shows whether a passage is included and which help is chosen', async ({
  page,
}) => {
  await start(page)
  await page.keyboard.press('Control+Shift+l')
  await page.locator('.deck-name strong').filter({ hasText: 'Kyoto in spring · Quiz' }).click()
  await page.locator('.choice').first().click()
  await page.locator('.study-explain').click()
  await tickShows(page, page.getByRole('checkbox', { name: 'Include passage' }))
  const memorize = button(page, 'Memorize')
  // Its frame stands around the word, so there is more to look at.
  await choiceShows(
    page,
    memorize,
    async () => {
      await memorize.click()
      await expect(memorize).toHaveAttribute('aria-pressed', 'true')
      await page.mouse.move(0, 0)
    },
    5,
  )
})

test('Tab shows where it is among found connections', async ({ page }) => {
  await start(page)
  await page.keyboard.press('Control+j')
  await command(page, 'Find connections')
  await button(page, 'Find keywords').click()
  await focusShows(page, page.getByRole('checkbox', { name: 'Link Portra 400' }), looks)
})

test('Tab shows where it is among grammar changes', async ({ page }) => {
  await page.route('https://api.openai.com/**', (route) => {
    const { input } = route.request().postDataJSON()
    const text = JSON.parse(input.split('Note or selected text as a JSON string: ').at(-1))
    return route.fulfill({ json: { output_text: text.replace('was', 'were') } })
  })
  await start(page)
  await write(page, 'We was here.')
  await page.keyboard.press('Control+j')
  await command(page, 'Fix grammar')
  await button(page, 'Connect AI').click()
  await page.getByRole('tab', { name: 'API key' }).click()
  await page.getByLabel('API key', { exact: true }).fill('only-for-this-test')
  await button(page, 'Use connection').click()
  await button(page, 'Fix grammar').click()
  await focusShows(page, page.getByRole('checkbox', { name: /^Change 1/ }), looks)
})

test('Tab shows when it reaches the position of a cover', async ({ page }) => {
  await start(page)
  await button(page, 'Change cover').first().click()
  await focusShows(page, page.getByRole('slider', { name: 'Cover position' }), looks)
})

test('Tab shows where it is in the form for a provider', async ({ page }) => {
  await start(page, '/app?panel=ai')
  await button(page, 'AI connection').click()
  await page.getByRole('tab', { name: 'API keys', exact: true }).click()
  for (const name of ['Provider', 'API key', 'Model'])
    await test.step(name, () => focusShows(page, page.getByLabel(name, { exact: true }), looks))
})

test('Tab shows which related note it reached on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await start(page)
  await page.keyboard.press('Control+Shift+g')
  const targets = page.locator('.related-leaf').getByRole('button')
  await expect(targets).toHaveCount(2)
  for (const i of [0, 1]) await focusShows(page, targets.nth(i), looks)
})

test('the hidden end of a link covers none of the words around it', async ({ page }) => {
  await start(page)
  const words = body(page).locator('p').filter({ hasText: 'Packing list' })
  // Without this the comparison below could pass by comparing nothing.
  await expect(words.locator('[aria-hidden=true]').filter({ hasText: ']]' })).toHaveCount(2)
  const shown = await paint(page, words, 2, looks)
  const without = await paint(
    page,
    words,
    2,
    looks,
    '[contenteditable] p [aria-hidden=true] { visibility: hidden !important }',
  )
  looks.forEach(({ name }, i) =>
    expect.soft(contrasting(shown[i], without[i]), 'no stray marks in ' + name).toBe(0),
  )
})

test('the selection toolbar shows that words are bold', async ({ page }) => {
  await start(page)
  await body(page).focus()
  await page.keyboard.press('Control+Home')
  await page.keyboard.press('Control+Shift+ArrowRight')
  const bold = button(page, 'Bold')
  await expect(bold).toHaveAttribute('aria-pressed', 'false')
  await choiceShows(page, bold, async () => {
    await page.keyboard.press('Control+b')
    await expect(bold).toHaveAttribute('aria-pressed', 'true')
    // The toolbar follows the wider words a moment later.
    await page.waitForTimeout(120)
  })
})

test('the table menu shows how a column is aligned', async ({ page }) => {
  await start(page)
  await newNote(page, 'Reading shelf')
  await body(page).focus()
  await page.keyboard.type('/table')
  await page.keyboard.press('Enter')
  await expect(body(page).getByRole('row')).toHaveCount(3)
  // The keyboard opens it on the left button, so the center one is never focused in a picture.
  const center = button(page, 'Align column center')
  const open = async (pressed: string) => {
    await page.keyboard.press('Alt+ArrowDown')
    await expect(button(page, 'Align column left')).toBeFocused()
    await expect(center).toHaveAttribute('aria-pressed', pressed)
  }
  await open('false')
  await choiceShows(page, center, async () => {
    await center.press('Enter')
    await expect(body(page)).toBeFocused()
    await open('true')
  })
})

for (const { what, typed, role, name } of [
  { what: 'block', typed: '/', role: 'gridcell', name: /Checklist/ },
  { what: 'linked note', typed: '[[', role: 'option', name: /Packing list/ },
] as const)
  test(`the arrow keys show which ${what} is chosen`, async ({ page }) => {
    await start(page)
    await newNote(page, 'Loose leaf')
    await page.mouse.move(0, 0)
    await body(page).focus()
    await page.keyboard.type(typed)
    const choice = page.getByRole(role, { name })
    await expect(choice).toHaveAttribute('aria-selected', 'false')
    await choiceShows(page, choice, async () => {
      await expect(async () => {
        await page.keyboard.press('ArrowDown')
        await expect(choice).toHaveAttribute('aria-selected', 'true', { timeout: 200 })
      }).toPass()
    })
  })

test('a narrow landing page shows which feature is open', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 })
  await page.goto('/')
  const files = page
    .getByRole('group', { name: 'Explore features' })
    .getByRole('button', { name: 'Files', exact: true })
  await expect(files).toHaveAttribute('aria-pressed', 'false')
  await choiceShows(page, files, async () => {
    await files.click()
    await expect(files).toHaveAttribute('aria-pressed', 'true')
    await page.mouse.move(0, 0)
  })
})
