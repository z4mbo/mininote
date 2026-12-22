import assert from 'node:assert/strict'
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
  const errors = []
  await Promise.all(
    [320, 390, 1024, 1380].map(async (width) => {
      const page = await browser.newPage({
        viewport: { width, height: 900 },
        reducedMotion: 'reduce',
      })
      page.on('pageerror', (e) => errors.push(e.message))
      await page.goto(host.resolvedUrls.local[0])
      const target = page.locator('.demo-wrap')
      await target.locator('[data-scene]').first().waitFor()
      await target.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
      // Start in reduced motion. A click explicitly opts into playback.
      const play = page.getByRole('button', { name: 'Play product tour' })
      const pause = page.getByRole('button', { name: 'Pause product tour' })
      const bar = page.locator('.tour-time > div')
      const progress = () => bar.evaluate((el) => el.style.transform)
      await play.waitFor()
      assert.equal(await target.locator('[inert][aria-hidden="true"]').count(), 1)
      const still = await progress()
      await page.waitForTimeout(280)
      assert.equal(await progress(), still)
      // Without motion the opening scene stands complete, with the picture of the poster.
      await target.locator('.note-cover img').evaluate((el) => el.decode())
      for (const part of ['.tour-companion', '.tour-remarks .near', '.demo-thread circle'])
        assert.equal(
          await target.locator(part).evaluate((el) => getComputedStyle(el).opacity),
          '1',
          part + ' at ' + width,
        )
      await play.click()
      await page.waitForTimeout(370)
      await pause.click()
      await play.waitFor()
      const stopped = await progress()
      assert.notEqual(stopped, still)
      await page.waitForTimeout(390)
      assert.equal(await progress(), stopped)
      await page.emulateMedia({ reducedMotion: 'no-preference' })
      await pause.waitFor()
      const nextState = {
        margin: '.tour-remarks article:nth-child(2).near',
        blocks: '.tour-list .tour-done',
        links: '.tour-resolved',
        passage: '.tour-saved',
        edit: '.prose ins',
      }
      // The thread is tied to words on the page, wherever that has come to rest.
      const tied = async () => {
        const start = await target.evaluate((el) => {
          const d = el.querySelector('.demo-thread path').getAttribute('d') ?? ''
          const [x, y] = d.match(/[\d.]+/g).map(Number)
          const book = el.querySelector('.tour-book').getBoundingClientRect()
          const sheet = el.querySelector('.work-area').getBoundingClientRect()
          return (
            book.left + x > sheet.left &&
            book.left + x < sheet.right &&
            book.top + y > sheet.top &&
            book.top + y < sheet.bottom
          )
        })
        assert.ok(start, 'thread at ' + width)
      }
      for (const frame of [
        'margin',
        'blocks',
        'links',
        'passage',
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
        'margin',
      ]) {
        await page.locator('[data-scene="' + frame + '"]').waitFor({ timeout: 38000 })
        await page.waitForTimeout(
          ['margin', 'scan', 'together', 'card', 'quiz', 'sync'].includes(frame) ? 2450 : 1360,
        )
        if (frame === 'blocks' || frame === 'links') {
          const card = target.locator(
            frame === 'blocks' ? '.tour-slash .printed-blocks' : '.tour-suggest',
          )
          const menu = await card.boundingBox()
          const frameBox = await target.boundingBox()
          const input = await target
            .locator(frame === 'blocks' ? '.tour-slash' : '.tour-link')
            .boundingBox()
          assert.ok(
            menu.y >= input.y + input.height && menu.y + menu.height < frameBox.y + frameBox.height,
            frame + ' at ' + width,
          )
          if (frame === 'blocks') assert.equal(await card.locator('.print-grid > span').count(), 16)
        }
        if (frame === 'margin') {
          await tied()
          // On the second round too, after the line was typed in the last scene.
          assert.equal(
            await target.locator('.tour-writing').textContent(),
            'Leave a little room in the day for getting lost.',
          )
        }
        // The page under the dialog keeps what was typed on it.
        if (frame === 'sync')
          assert.match(
            await target.locator('.tour-shared').textContent(),
            /Meet at the tea house at ten/,
          )
        await target.screenshot({ path: 'artifacts/screens/tour-' + width + '-' + frame + '.png' })
        if ((await page.locator('[data-scene]').getAttribute('data-scene')) !== frame)
          throw Error('Tour skipped ' + frame)
        if (nextState[frame]) {
          await target
            .locator('[data-scene="' + frame + '"] ' + nextState[frame])
            .waitFor({ timeout: 2600 })
          await page.waitForTimeout({ passage: 1300, margin: 900 }[frame] ?? 540)
          if (frame === 'margin') await tied()
          await target.screenshot({
            path: 'artifacts/screens/tour-' + width + '-' + frame + '-after.png',
          })
        }
        console.log(width, frame, 'ok')
      }
      await page.close()
    }),
  )
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  await host.close()
}
