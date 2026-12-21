import { chromium } from '@playwright/test'
import { preview } from 'vite'
import { mkdir } from 'node:fs/promises'
const host = await preview({
  logLevel: 'error',
  preview: { host: '127.0.0.1', port: 4397, strictPort: false },
})
const browser = await chromium.launch()
await mkdir('artifacts/screens', { recursive: true })
try {
  await Promise.all(
    [390, 1380].map(async (width) => {
      const page = await browser.newPage({ viewport: { width, height: 900 } })
      page.on('pageerror', (e) => console.error(e.message))
      await page.goto(host.resolvedUrls.local[0])
      const target = page.locator('.demo-wrap')
      await target.locator('[data-scene]').first().waitFor()
      await target.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
      for (const frame of [
        'write',
        'blocks',
        'links',
        'edit',
        'scan',
        'graph',
        'study',
        'card',
        'quiz',
        'template',
        'together',
        'sync',
        'write',
      ]) {
        await page.locator('[data-scene="' + frame + '"]').waitFor({ timeout: 38000 })
        await page.waitForTimeout(
          ['scan', 'together', 'card', 'quiz', 'sync'].includes(frame) ? 2450 : 1360,
        )
        await target.screenshot({ path: 'artifacts/screens/tour-' + width + '-' + frame + '.png' })
        if ((await page.locator('[data-scene]').getAttribute('data-scene')) !== frame)
          throw Error('Tour skipped ' + frame)
        console.log(width, frame, 'ok')
      }
      await page.close()
    }),
  )
} finally {
  await browser.close()
  await host.close()
}
