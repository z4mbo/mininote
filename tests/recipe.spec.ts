import { test, expect, type Page } from '@playwright/test'
import { pasta } from '../src/landing/pasta'
import { button, source, start, saved, write } from './helpers'

async function cook(page: Page) {
  await page.keyboard.press('Control+p')
  const box = page.getByLabel('Search commands')
  await box.fill('cook this')
  await box.press('Enter')
  await expect(page.getByRole('dialog', { name: 'Cooking mode' })).toBeVisible()
}

test('cooking is temporary and uses the note as it was opened', async ({ page, context }) => {
  await start(page)
  await write(page, pasta)
  await saved(page)
  const peer = await context.newPage()
  await peer.goto('/app')
  await expect(peer.getByLabel('Note title', { exact: true })).toBeVisible()
  await cook(page)
  const box = page.getByRole('checkbox', { name: '180 g spaghetti' })
  await box.check()
  await expect(page.locator('.prep-progress')).toContainText('1 of 6 ready')
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('.directions')).toContainText('Finely grate')
  await button(page, 'Reset list').click()
  await expect(box).not.toBeChecked()
  await box.check()
  const changed = pasta.replace('180 g', '300 g').replace('Finely grate', 'Roughly grate')
  await write(peer, changed)
  await saved(peer)
  await peer.close()
  await page.bringToFront()
  await expect(page.locator('.recipe-update')).toBeVisible({ timeout: 9000 })
  await expect(box).toBeChecked()
  await expect(page.locator('.directions')).toContainText('Finely grate')
  await button(page, 'Close cooking mode').click()
  await expect(source(page)).toHaveValue(changed)
  await page.keyboard.press('Escape')
  await button(page, 'Note options').click()
  await button(page, 'Cook this recipe').click()
  await expect(page.getByRole('checkbox', { name: '300 g spaghetti' })).not.toBeChecked()
  await page.keyboard.press('End')
  await button(page, 'Finish').click()
  await expect(page.locator('.recipe-after')).toContainText('Save a little extra')
  await button(page, 'Done').click()
  await expect(source(page)).toHaveValue(changed)
})

test('timer follows the steps, survives a pause and requires confirmation to leave', async ({
  page,
}) => {
  await start(page)
  await write(page, pasta)
  await cook(page)
  await button(page, 'Start timer for 9 minutes').click()
  await button(page, 'Pause timer').click()
  await button(page, 'Next step').click()
  await expect(page.locator('.directions')).toContainText('Step 2')
  await expect(page.getByText('Paused', { exact: true })).toBeVisible()
  await button(page, 'Go to timer on step 1').click()
  await expect(page.locator('.directions')).toContainText('Step 1')
  await button(page, 'Resume timer').click()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog', { name: 'Stop the timer?' })).toBeVisible()
  await button(page, 'Keep cooking').click()
  await expect(page.getByRole('timer')).toBeVisible()
  await button(page, 'Close cooking mode').click()
  await button(page, 'Stop and close').click()
  await expect(page.locator('dialog[open]')).toHaveCount(0)
  await expect(source(page)).toHaveValue(pasta)
})

test('a narrow screen supports a visual countdown, a trip back to ingredients and long methods', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 590 })
  await start(page)
  await write(
    page,
    pasta
      .replace('9 minutes', '2 seconds')
      .replace('## Next time', '5. Taste.\n6. Plate.\n7. Finish.\n\n## Next time'),
  )
  await cook(page)
  await button(page, 'Start cooking').click()
  await button(page, 'Start timer for 2 seconds').click()
  await button(page, 'Ingredients').click()
  await expect(page.getByRole('timer')).toBeVisible()
  await expect(page.getByText('Time’s up')).toBeVisible({ timeout: 6500 })
  await button(page, 'Go to timer on step 1').click()
  await button(page, 'Dismiss timer').click()
  await page.getByLabel('Jump to step').selectOption('5')
  await expect(page.locator('.directions')).toContainText('Plate.')
  await expect(button(page, 'Next step')).toBeInViewport()
  expect(
    await page.locator('.recipe-spread').evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBe(0)
  await button(page, 'Close cooking mode').click()
})
test('keeps the screen on only when requested, releases the lock and handles a refusal', async ({
  page,
}) => {
  await page.addInitScript(() => {
    let attempts = 0
    Object.defineProperty(navigator, 'wakeLock', {
      value: {
        request: async () => {
          if (++attempts > 1) throw Error('declined')
          document.documentElement.dataset.screen = 'lit'
          const handle = new EventTarget()
          return Object.assign(handle, {
            released: false,
            release: async () => {
              document.documentElement.dataset.screen = 'off'
              handle.dispatchEvent(new Event('release'))
            },
          })
        },
      },
    })
  })
  await start(page)
  await write(page, pasta)
  await cook(page)
  await expect(page.locator('html')).not.toHaveAttribute('data-screen', 'lit')
  await button(page, 'Keep awake').click()
  await expect(page.locator('html')).toHaveAttribute('data-screen', 'lit')
  await button(page, 'Close cooking mode').click()
  await expect(page.locator('html')).toHaveAttribute('data-screen', 'off')
  await cook(page)
  await button(page, 'Keep awake').click()
  await expect(page.locator('.recipe-wake-status')).toContainText('can’t keep')
  await expect(page.locator('.recipe-wake')).toHaveAttribute('aria-pressed', 'false')
})
