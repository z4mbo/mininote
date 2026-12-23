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
      const page = await browser.newPage({ viewport: { width, height: 900 } })
      page.on('pageerror', (e) => errors.push(e.message))
      const scripts = []
      page.on('request', (req) => {
        if (req.resourceType() === 'script') scripts.push(new URL(req.url()).pathname)
      })
      const target = page.locator('.demo-wrap')
      const stage = page.locator('[data-scene]')
      const center = () =>
        target.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
      // Where the words of the first page stand, in the poster and then in the tour.
      const words = (list) =>
        target.evaluate(async (el, list) => {
          await document.fonts.ready
          const box = el.querySelector('.demo-border > *').getBoundingClientRect()
          return list
            .flatMap((query) => [...el.querySelectorAll(query)])
            .map((node) => {
              const range = document.createRange()
              range.selectNodeContents(node)
              const text = range.getBoundingClientRect()
              return [text.left - box.left, text.top - box.top].map(Math.round)
            })
        }, list)
      await page.route('**/assets/Example-*.js', (route) => route.abort())
      await page.goto(host.resolvedUrls.local[0])
      await center()
      const room = (await target.boundingBox()).height
      const poster = await words(['strong', 'p', 'b', 'li:nth-child(n + 2)', 'em'])
      await page.unroute('**/assets/Example-*.js')
      await page.reload()
      await center()
      await stage.waitFor()
      const play = page.getByRole('button', { name: 'Play the tour' })
      const pause = page.getByRole('button', { name: 'Pause the tour' })
      const slider = page.getByRole('slider', { name: 'Tour scene' })
      const at = async () => [
        await stage.getAttribute('data-scene'),
        await stage.getAttribute('data-cue'),
        await slider.inputValue(),
      ]
      await play.waitFor()
      assert.equal(await target.locator('[inert][aria-hidden="true"]').count(), 1)
      assert.ok(Math.abs((await target.boundingBox()).height - room) < 1.5, 'room at ' + width)
      const first = await words([
        '.note-title',
        '.tour-opening p',
        'h2',
        '.tour-list > :nth-child(n + 2) > div',
        '.tour-writing > span',
      ])
      assert.equal(first.length, poster.length)
      for (const [i, point] of first.entries())
        for (const axis of [0, 1])
          assert.ok(
            Math.abs(point[axis] - poster[i][axis]) <= 1,
            'poster at ' + width + ': ' + poster + ' / ' + first,
          )
      // Motion is allowed here, and still nothing moves or loads until it is asked for.
      await target.locator('.note-cover img').evaluate((el) => el.decode())
      const rest = ['write', '0', '0']
      const quiet = async () => {
        assert.deepEqual(await at(), rest)
        assert.equal(
          await target
            .locator(':is(.tour-companion, .demo-thread, .tour-view):not(.leaving)')
            .count(),
          0,
        )
        for (const copy of await target.locator('.leaving').all())
          assert.equal(await copy.isVisible(), false)
        assert.equal(
          await target.locator('.tour-writing').textContent(),
          'Leave a little room in the day for getting lost.',
        )
        for (const corner of await target.locator('.corner').all())
          assert.equal(await corner.evaluate((el) => getComputedStyle(el).opacity), '0')
      }
      const moving = () =>
        target.evaluate(
          (el) =>
            el.getAnimations({ subtree: true }).filter((a) => a.playState === 'running').length,
        )
      await page.waitForTimeout(1200)
      await quiet()
      assert.equal(await moving(), 0, 'motion at rest at ' + width)
      const deferred = /\/(TourScenes|Graph|Pond)-/
      assert.ok(!scripts.some((path) => deferred.test(path)), 'scenes loaded before play')
      await target.screenshot({ path: 'artifacts/screens/tour-' + width + '-rest.png' })

      // The slider reaches every scene from the keyboard, and shows it complete.
      await slider.focus()
      await page.keyboard.press('ArrowRight')
      await page.locator('[data-scene="margin"]').waitFor()
      assert.ok(scripts.some((path) => deferred.test(path)))
      assert.match(await slider.getAttribute('aria-valuetext'), /^2 of 21: Notes in the margin/)
      assert.equal(
        await target.locator('.tour-caption p').textContent(),
        'Notes in the margin, tied to your words',
      )
      await page.waitForTimeout(100)
      for (const part of [
        '.tour-companion',
        '.tour-remarks .near',
        ...(width < 700 ? [] : ['.demo-thread circle']),
      ])
        assert.equal(
          await target.locator(part).evaluate((el) => getComputedStyle(el).opacity),
          '1',
          part + ' at ' + width,
        )
      const typed = {
        links: ['.tour-link [data-typewriter]', '[[Pack'],
        passage: ['.tour-excerpt [data-typewriter]', 'Walk the canal at first light.'],
        template: ['.tour-name [data-typewriter]', 'A day in Nara'],
        together: ['.tour-shared [data-typewriter]', 'Meet at the tea house at ten.'],
      }
      const reached = new Set(['margin'])
      for (let stop = 2; stop <= 20; stop++) {
        await page.keyboard.press('ArrowRight')
        const [scene, cue, value] = await at()
        assert.equal(value, String(stop))
        reached.add(scene)
        if (cue === '0' && typed[scene])
          assert.equal(await target.locator(typed[scene][0]).textContent(), typed[scene][1])
      }
      assert.equal(reached.size, 14)
      await page.keyboard.press('Home')
      await quiet()
      // A finger or a mouse sets the same slider.
      const track = await slider.boundingBox()
      assert.ok(track.height >= 44, 'slider height at ' + width)
      assert.ok((await play.boundingBox()).height >= 44, 'button height at ' + width)
      for (const y of [2, track.height / 2, track.height - 2]) {
        await page.keyboard.press('Home')
        await page.mouse.click(track.x + track.width / 2, track.y + y)
        assert.equal(await slider.inputValue(), '10', 'seeking at ' + width)
      }
      await play.waitFor()

      // With reduced motion it plays only on request, and lines appear at once.
      await page.keyboard.press('Home')
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.waitForTimeout(280)
      assert.deepEqual(await at(), rest)
      await play.click()
      await page.locator('[data-scene="links"]').waitFor({ timeout: 25000 })
      assert.equal(await target.locator('.tour-link [data-typewriter]').textContent(), '[[Pack')
      await pause.click()
      await play.waitFor()
      const stopped = await at()
      // Longer than any part of this scene.
      await page.waitForTimeout(2400)
      assert.deepEqual(await at(), stopped)
      // A change of the setting ends motion. It never begins it.
      await page.emulateMedia({ reducedMotion: 'no-preference' })
      await page.waitForTimeout(280)
      await play.click()
      await pause.waitFor()
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await play.waitFor()
      await page.emulateMedia({ reducedMotion: 'no-preference' })
      await page.waitForTimeout(280)
      assert.equal(await pause.count(), 0)
      // Out of view it waits.
      await slider.focus()
      await page.keyboard.press('Home')
      await play.click()
      await page.evaluate(() => scrollTo({ top: document.body.scrollHeight, behavior: 'instant' }))
      await page.waitForTimeout(400)
      const hidden = await at()
      await page.waitForTimeout(3800)
      assert.deepEqual(await at(), hidden)
      await center()
      const nextState = {
        margin: '.tour-remarks article:nth-child(2).near',
        blocks: '.tour-list .tour-done',
        links: '.tour-resolved',
        passage: '.tour-saved',
        edit: '.prose ins',
      }
      // The thread is tied to words on the page, wherever that has come to rest.
      const tied = async () => {
        if (width < 700) {
          // On a phone no line crosses the text. The words themselves are marked, and in view.
          assert.equal(await target.locator('.demo-thread').isVisible(), false)
          const cue = await stage.getAttribute('data-cue')
          const cited = target.locator(
            cue === '0' ? '.tour-opening .tour-cited' : '.tour-list .tour-cited',
          )
          assert.notEqual(
            await cited.evaluate((el) => getComputedStyle(el).backgroundColor),
            'rgba(0, 0, 0, 0)',
          )
          const mark = await cited.boundingBox()
          const remark = await target.locator('.tour-companion').boundingBox()
          assert.ok(mark.y + mark.height <= remark.y, 'cited words at ' + width)
          return
        }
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
          assert.equal(
            await target.locator('.tour-writing').textContent(),
            'Leave a little room in the day for getting lost.',
          )
        }
        // The dialog says what the app says, and shows its templates within the frame.
        if (frame === 'template') {
          const card = target.locator('.tour-veil .compose-note')
          assert.deepEqual(await card.locator('option').allTextContents(), ['Travel', 'City guide'])
          assert.equal(await card.getByLabel('New folder').isVisible(), true)
          assert.equal(await card.locator('.template-new').isVisible(), width > 500)
          assert.equal(await card.locator('.pattern-strip button').first().isVisible(), true)
          const sheet = await card.boundingBox()
          const room = await target.locator('.demo-border').boundingBox()
          assert.ok(
            sheet.y >= room.y && sheet.y + sheet.height <= room.y + room.height,
            'dialog at ' + width,
          )
        }
        // The page under the dialog keeps what was typed on it.
        if (frame === 'sync')
          assert.match(
            await target.locator('.tour-shared').textContent(),
            /Meet at the tea house at ten/,
          )
        await target.screenshot({ path: 'artifacts/screens/tour-' + width + '-' + frame + '.png' })
        if ((await stage.getAttribute('data-scene')) !== frame) throw Error('Tour skipped ' + frame)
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
      // Told once, it comes to rest on the page it began with.
      await play.waitFor({ timeout: 8000 })
      await page.waitForTimeout(700)
      await quiet()
      assert.equal(await moving(), 0, 'motion after the end at ' + width)
      await page.close()
    }),
  )
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  await host.close()
}
