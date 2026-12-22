import { test, expect, type Page } from '@playwright/test'
import { start, button, body } from './helpers'

async function setup(page: Page) {
  await start(page, '/app?panel=ai')
  await button(page, 'AI connection').click()
  return page.getByRole('dialog', { name: 'AI connection' })
}
const tab = (page: Page, name: string) => page.getByRole('tab', { name, exact: true })
const key = (page: Page) => page.getByLabel('API key', { exact: true })

test('setup is keyboard navigable and keys never move between providers or persist across reloads', async ({
  page,
}) => {
  const external: string[] = []
  await page.route(
    (url) => /^http/.test(url.protocol) && !['127.0.0.1', 'localhost'].includes(url.hostname),
    (route) => {
      external.push(route.request().url())
      return route.abort()
    },
  )
  const modal = await setup(page)
  await expect(tab(page, 'My chat')).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expect(tab(page, 'API keys')).toBeFocused()
  await expect(tab(page, 'API keys')).toHaveAttribute('aria-selected', 'true')
  await expect(button(page, 'Use connection')).toBeDisabled()
  await key(page).fill('only-for-openai')
  await button(page, 'Reveal API key').click()
  await expect(key(page)).toHaveAttribute('type', 'text')
  const provider = page.getByLabel('Provider', { exact: true })
  await provider.selectOption('anthropic')
  await expect(key(page)).toHaveValue('')
  await expect(key(page)).toHaveAttribute('type', 'password')
  await expect(button(page, 'Use connection')).toBeDisabled()
  await expect(page.getByLabel('Model', { exact: true })).toHaveValue(/claude/)
  await key(page).fill('test-connection-only')
  await button(page, 'Use connection').click()
  await expect(modal).not.toBeVisible()
  await expect(button(page, 'Anthropic · Claude')).toBeVisible()
  await button(page, 'AI connection').click()
  await expect(key(page)).toHaveValue('test-connection-only')
  await page.reload()
  await expect(body(page)).toBeVisible()
  await page.keyboard.press('Control+j')
  await expect(button(page, 'Connect AI')).toBeVisible()
  await button(page, 'AI connection').click()
  await tab(page, 'API keys').click()
  await provider.selectOption('anthropic')
  await expect(key(page)).toHaveValue('')
  expect(external).toEqual([])
})

test('a chat preference only opens the clean provider address, copying is explicit and review is local', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 795 })
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (s: string) => {
          document.body.dataset.clip = s
        },
      },
    })
    window.open = (url?: string | URL) => {
      document.body.dataset.chat = String(url)
      return null
    }
  })
  const modal = await setup(page)
  await page.getByLabel('Chat app', { exact: true }).selectOption('Claude')
  await button(page, 'Use connection').click()
  await expect(modal).not.toBeVisible()
  const message = 'How much film should I pack?'
  await page.getByLabel('AI instructions').fill(message)
  await button(page, 'Send').click()
  await expect(page.getByLabel('Chat reply')).toBeVisible()
  await expect(page.locator('body')).not.toHaveAttribute('data-clip')
  await expect(page.locator('body')).not.toHaveAttribute('data-chat')
  await page.getByText('View prompt', { exact: true }).click()
  const prepared = await page.getByLabel('Prepared prompt').inputValue()
  expect(prepared).toContain(message)
  await button(page, 'Copy prompt').click()
  await expect(page.locator('body')).toHaveAttribute('data-clip', prepared)
  await expect(page.locator('.letter')).toHaveClass(/sealed/)
  await button(page, 'Open Claude').click()
  await expect(page.locator('body')).toHaveAttribute('data-chat', 'https://claude.ai/new')
  await page.getByLabel('Chat reply').fill('You planned one roll of film.')
  await button(page, 'Review reply').click()
  await expect(page.getByText('You planned one roll of film.')).toBeVisible()
  await expect(body(page)).not.toContainText('You planned one roll of film.')
})

test('device availability doesn’t start a model and unsupported browsers can switch back', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'LanguageModel', {
      value: {
        availability: async () => (document.body.dataset.installed ? 'available' : 'downloadable'),
        create: async () => {
          document.body.dataset.started = 'yes'
          return {
            prompt: async () => 'Local reply.',
            destroy: () => {
              document.body.dataset.modelClosed = 'yes'
            },
          }
        },
      },
    })
  })
  await page.setViewportSize({ width: 320, height: 585 })
  await setup(page)
  await page.keyboard.press('End')
  await expect(tab(page, 'On device')).toBeFocused()
  const device = page.getByLabel('Local model')
  await device.selectOption('device')
  await expect(page.getByRole('status').filter({ hasText: 'No built-in model' })).toBeVisible()
  await expect(button(page, 'Use connection')).toBeDisabled()
  await device.selectOption('ollama')
  await page.evaluate(() => {
    document.body.dataset.installed = '1'
  })
  await device.selectOption('device')
  await expect(button(page, 'Use connection')).toBeEnabled()
  await button(page, 'Use connection').click()
  await expect(page.locator('body')).not.toHaveAttribute('data-started')
  await page.getByLabel('AI instructions').fill('Can you help me plan a walk?')
  await button(page, 'Send').click()
  await expect(page.getByText('Local reply.', { exact: true })).toBeVisible()
  await expect(page.locator('body')).toHaveAttribute('data-model-closed', 'yes')
})
