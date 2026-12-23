import { chromium, webkit } from '@playwright/test'
import { makeServer, generateKey } from '../server/index.mjs'
import { digest } from '../server/protocol.mjs'
import { mkdtemp, rm } from 'node:fs/promises'
import os from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { starters } from '../src/core/starters.ts'

const prod = 'https://mininote.imbored.fun'
const external = process.argv.includes('--live')
const dir = external ? null : await mkdtemp(join(os.tmpdir(), 'mininote-site-'))
const server = external ? null : await makeServer({ folder: dir, hash: digest(generateKey()) })
if (server) {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
}
const base = external ? prod : 'http://127.0.0.1:' + server.address().port
const browser = await (process.env.WEBKIT ? webkit : chromium).launch()
const errors = []
// Every target takes a finger, and none lies under another.
async function reachable(targets, where, width = 44) {
  const boxes = await targets.evaluateAll((nodes) =>
    nodes
      .filter((el) => el.checkVisibility())
      .map((el) => {
        el.scrollIntoView({ block: 'center', behavior: 'instant' })
        const { left, top, right, bottom } = el.getBoundingClientRect()
        const x = (left + right) / 2
        const name = el.getAttribute('aria-label') ?? el.textContent.trim()
        // Just inside each edge, and in the middle.
        const own = [top + 2, (top + bottom) / 2, bottom - 2].every((y) =>
          el.contains(document.elementFromPoint(x, y)),
        )
        return { name, own, width: right - left, height: bottom - top, right }
      }),
  )
  assert.ok(boxes.length, 'No targets' + where)
  const room = await targets.page().evaluate(() => innerWidth)
  for (const box of boxes) {
    // Layout works in 1/64 px.
    assert.ok(box.height >= 43.98, box.name + ' is ' + box.height + 'px tall' + where)
    assert.ok(box.width >= width - 0.02, box.name + ' is ' + box.width + 'px wide' + where)
    assert.ok(box.own, box.name + ' is covered' + where)
    assert.ok(box.right <= room, box.name + ' leaves the page' + where)
  }
}
// Tab leaves the focus beside the chosen button. The arrows go on from the focus, around both ends.
async function steps(group, keys, where) {
  const buttons = group.locator('button')
  const last = (await buttons.count()) - 1
  await buttons.first().click()
  for (const [from, key, to] of [
    [2, keys[1], 3],
    [last, keys[1], 0],
    [0, keys[0], last],
    [1, keys[0], 0],
  ]) {
    await buttons.nth(from).focus()
    await group.page().keyboard.press(key)
    const next = await buttons.nth(to).evaluate((el) => {
      const { top, bottom } = el.getBoundingClientRect()
      return {
        focused: el === document.activeElement && el.matches(':focus-visible'),
        pressed: el.getAttribute('aria-pressed'),
        seen: top >= 0 && bottom <= innerHeight,
      }
    })
    assert.deepEqual(
      next,
      { focused: true, pressed: 'true', seen: true },
      key + ' from ' + from + where,
    )
    assert.equal(await group.locator('[aria-pressed=true]').count(), 1)
  }
}
async function response(path) {
  const r = await fetch(base + path, { signal: AbortSignal.timeout(18000), redirect: 'manual' })
  assert.equal(r.status, 200, path + ' status ' + r.status)
  return r
}
try {
  const expected = ['/', ...starters.map((item) => '/uses/' + item.slug)]
  const xml = await (await response('/sitemap.xml')).text()
  const robots = await (await response('/robots.txt')).text()
  assert.ok(robots.includes(prod + '/sitemap.xml'))
  assert.deepEqual(
    [...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]),
    expected.map((path) => prod + path),
  )
  const titles = new Set(),
    summary = new Set()
  const staticPage = await browser.newPage({
    javaScriptEnabled: false,
    viewport: { width: 375, height: 812 },
  })
  for (const path of expected) {
    const res = await staticPage.goto(base + path, { waitUntil: 'domcontentloaded' })
    assert.equal(res.status(), 200)
    assert.ok(!res.headers()['x-robots-tag']?.includes('noindex'))
    const title = await staticPage.title()
    assert.ok(title.includes('Mininote'))
    titles.add(title)
    const meta = await staticPage.locator('meta[name=description]').getAttribute('content')
    assert.ok(meta?.length >= 70)
    summary.add(meta)
    assert.equal(await staticPage.locator('link[rel=canonical]').getAttribute('href'), prod + path)
    assert.equal(
      await staticPage.locator('meta[property="og:url"]').getAttribute('content'),
      prod + path,
    )
    const imageURL = await staticPage.locator('meta[property="og:image"]').getAttribute('content')
    assert.ok(
      (await response(new URL(imageURL).pathname)).headers
        .get('content-type')
        ?.startsWith('image/'),
    )
    const json = JSON.parse(
      await staticPage.locator('script[type="application/ld+json"]').textContent(),
    )
    assert.equal(json['@context'], 'https://schema.org')
    assert.equal(await staticPage.locator('h1').count(), 1)
    assert.ok(await staticPage.locator('h1').isVisible())
    if (path === '/') {
      for (const url of expected.slice(1))
        assert.ok((await staticPage.locator('a[href="' + url + '"]').count()) > 0, url)
    } else {
      const item = starters.find((item) => path.endsWith(item.slug))
      assert.ok((await staticPage.locator('article').innerText()).length > 650)
      assert.equal(await (await response('/templates/' + item.slug + '.md')).text(), item.text)
    }
  }
  assert.equal(titles.size, expected.length)
  assert.equal(summary.size, expected.length)
  await staticPage.close()
  console.log(
    'Static HTML, descriptions, structured data, canonical URLs, images and template downloads verified for all',
    titles.size,
    'public pages.',
  )
  for (const url of ['/app', '/app/shared', '/app/join', '/s/example']) {
    const res = await response(url),
      html = await res.text()
    assert.match(res.headers.get('x-robots-tag') ?? '', /noindex/)
    assert.match(html, /name="robots" content="noindex/)
    assert.doesNotMatch(html, /rel="canonical"|application\/ld\+json|class="landing"/)
  }
  console.log(
    'Public snapshot, editor, invite and workspace paths serve only the noindex app shell.',
  )
  const phone = await browser.newPage({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    reducedMotion: 'reduce',
  })
  const pictures = new Set()
  phone.on('request', (req) => {
    if (req.resourceType() === 'image') pictures.add(new URL(req.url()).pathname)
  })
  await phone.goto(base + '/')
  const cover = phone.locator('#tour .note-cover img')
  await cover.waitFor()
  await phone.waitForFunction(() =>
    ['.morning img', '#tour .note-cover img'].every(
      (query) => document.querySelector(query)?.naturalWidth > 0,
    ),
  )
  assert.equal(
    await phone.locator('.morning img').evaluate((img) => new URL(img.currentSrc).pathname),
    '/site/lake.webp',
  )
  assert.equal(await cover.evaluate((img) => new URL(img.currentSrc).pathname), '/site/spring.webp')
  for (const name of [
    '/hero.webp',
    '/kyoto.webp',
    ...starters.map((item) => '/art/' + item.art + '.webp'),
  ])
    assert.ok(!pictures.has(name), 'Unnecessary original image on a phone: ' + name)
  assert.ok((await (await response('/site/lake.webp')).arrayBuffer()).byteLength < 60_000)
  assert.ok((await (await response('/site/spring.webp')).arrayBuffer()).byteLength < 95_000)
  await phone.close()
  console.log(
    'The mobile landscape and tour load under 155 KB combined, without downloading the originals.',
  )
  const p = await browser.newPage({
    viewport: { width: 1280, height: 800 },
    reducedMotion: 'reduce',
  })
  p.setDefaultTimeout(7500)
  p.on('pageerror', (err) => errors.push(err.message))
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 200))
  })
  const remote = []
  p.on('request', (req) => {
    if (/^https?:/.test(req.url()) && new URL(req.url()).origin !== base)
      remote.push(new URL(req.url()).origin)
  })
  // On a short window the tour starts below the edge, and waits there.
  for (const width of [320, 390, 768, 1440]) {
    await p.setViewportSize({ width, height: 300 })
    await p.goto(base + '/', { waitUntil: 'networkidle' })
    assert.equal(await p.locator('.tour-poster').count(), 1)
    assert.equal(await p.locator('#tour [data-scene]').count(), 0, 'Tour loaded early at ' + width)
    const below = () => p.locator('#templates').evaluate((el) => el.offsetTop)
    const before = await below()
    // One way in is the keyboard, the other is to scroll there.
    if (width === 390) await p.getByRole('link', { name: 'Start writing' }).first().focus()
    else await p.locator('#tour').evaluate((el) => el.scrollIntoView({ behavior: 'instant' }))
    await p.locator('#tour [data-scene]').waitFor()
    assert.equal(await below(), before, 'The tour moves the page at ' + width)
    assert.equal(await p.locator('.landing .scene canvas').count(), 0)
    assert.ok(await p.evaluate(() => document.body.scrollWidth <= innerWidth))
    for (const link of await p.getByRole('link', { name: 'Start writing' }).all())
      assert.equal(await link.getAttribute('href'), '/app?new=1')
    for (const link of await p.getByRole('link', { name: 'Open app' }).all())
      assert.equal(await link.getAttribute('href'), '/app')
    const targets = p.locator(
      ':is(.land-head, .land-foot, .hero-buttons, .plans, .closing) :is(a, button)',
    )
    for (const target of await targets.all()) {
      const box = await target.boundingBox()
      if (box) assert.ok(box.height >= 44, (await target.textContent()) + ' height at ' + width)
    }
    const menu = p.getByRole('button', { name: 'Open navigation' })
    assert.equal(await menu.isVisible(), width <= 700)
    if (width <= 700) {
      await menu.click()
      const sheet = p.getByRole('dialog', { name: 'Menu' })
      await sheet.waitFor()
      await p.keyboard.press('Escape')
      await sheet.waitFor({ state: 'hidden' })
      assert.ok(await menu.evaluate((el) => el === document.activeElement))
      await menu.click()
      await sheet.getByRole('link', { name: 'FAQ' }).click()
      await sheet.waitFor({ state: 'hidden' })
      await p.waitForFunction(() => {
        const { top } = document.querySelector('#faq').getBoundingClientRect()
        return location.hash === '#faq' && top >= 0 && top < innerHeight
      })
    }
  }
  console.log('The tour loads on approach without moving the page. Links and menu verified.')
  // Where the painting holds its sun, its left pine and its boat, as shares of its own size.
  const drawn = {
    sun: [0.801, 0.401, 0.828, 0.449],
    pine: [0, 0.217, 0.212, 0.964],
    boat: [0.17, 0.78, 0.215, 0.855],
  }
  // The second number is a scrollbar that takes its room from the page.
  for (const [width, bar] of [
    ...[320, 360, 375, 390, 430, 480, 540, 541, 600, 700, 701, 768, 1024, 1440].map((w) => [w, 0]),
    [375, 10],
    [390, 10],
    [430, 17],
  ]) {
    await p.setViewportSize({ width, height: 812 })
    await p.goto(base + '/')
    const { marks, buttons, tour } = await p.evaluate(
      async ({ drawn, bar }) => {
        document.body.style.marginRight = bar + 'px'
        await document.fonts.ready
        const box = (el) => {
          const { left, top, right, bottom } = el.getBoundingClientRect()
          return { left, top, right, bottom }
        }
        const at = box(document.querySelector('.morning .painting'))
        const x = (share) => at.left + share * (at.right - at.left)
        const y = (share) => at.top + share * (at.bottom - at.top)
        return {
          marks: Object.fromEntries(
            Object.entries(drawn).map(([name, [left, top, right, bottom]]) => [
              name,
              { left: x(left), top: y(top), right: x(right), bottom: y(bottom) },
            ]),
          ),
          buttons: [...document.querySelectorAll('.hero-buttons .button')].map(box),
          tour: box(document.querySelector('.demo-border')),
        }
      },
      { drawn, bar },
    )
    const where = ' at ' + width + (bar ? ' with a scrollbar' : '')
    const gap = (a, b) =>
      Math.hypot(
        Math.max(0, a.left - b.right, b.left - a.right),
        Math.max(0, a.top - b.bottom, b.top - a.bottom),
      )
    assert.equal(buttons.length, 2)
    for (const button of buttons)
      for (const name of ['sun', 'pine'])
        assert.ok(gap(marks[name], button) >= 10, 'The ' + name + ' crowds a button' + where)
    assert.ok(gap(marks.sun, tour) >= 10, 'The sun crowds the tour' + where)
    if (width <= 540) assert.ok(marks.boat.bottom < tour.top, 'The tour hides the boat' + where)
  }
  console.log('The painted sun, pine and boat stand clear of the buttons and tour at 320–1440px.')
  for (const [from, to, title] of [
    ['/?ref=a%20b&download&ref=c#faq', '/?ref=a%20b&ref=c#faq', 'Download Mininote'],
    ['/?waitlist=ai', '/', 'Join early access'],
  ]) {
    await p.goto(base + from)
    const dialog = p.getByRole('dialog', { name: title })
    await dialog.waitFor()
    assert.equal(p.url(), base + from)
    const entries = await p.evaluate(() => history.length)
    await dialog.getByRole('button', { name: 'Close', exact: true }).click()
    await dialog.waitFor({ state: 'hidden' })
    assert.equal(p.url(), base + to)
    assert.equal(await p.evaluate(() => history.length), entries)
    await p.reload({ waitUntil: 'networkidle' })
    assert.equal(await dialog.count(), 0, title + ' came back after a refresh')
  }
  console.log('A dismissed dialog stays closed after a refresh and leaves the address intact.')
  await p.setViewportSize({ width: 1280, height: 800 })
  await p.goto(base + '/#tour')
  await p.locator('#tour .prose').waitFor()
  await p.getByRole('button', { name: 'Download', exact: true }).first().click()
  const builds = p.locator('.download-row a')
  await builds.first().waitFor()
  assert.equal(await builds.count(), 4)
  for (const a of await builds.all())
    assert.match(
      await a.getAttribute('href'),
      /^https:\/\/github.com\/z4mbo\/mininote\/releases\/download\/v/,
    )
  await p.keyboard.press('Escape')
  const source = p.locator('#source')
  await source.locator('.folded-crane').waitFor()
  await p.evaluate(() => document.fonts.ready)
  const star = source.locator('.github-star')
  assert.equal(await star.getAttribute('href'), 'https://github.com/z4mbo/mininote')
  for (const width of [320, 375, 390, 760, 761, 768, 810, 980, 1024, 1440]) {
    await p.setViewportSize({ width, height: 820 })
    const links = await source.locator('.open-links a').evaluateAll((nodes) =>
      nodes.map((el) => {
        const { top, height, left, right } = el.getBoundingClientRect()
        return { top, height, left, right }
      }),
    )
    assert.equal(links.length, 2)
    assert.ok(
      links.every((link) => link.height >= 44 && link.left >= 0 && link.right <= width),
      'Open source links at ' + width,
    )
    assert.ok(Math.abs(links[0].top - links[1].top) < 4, 'Open source links wrap at ' + width)
  }
  await star.focus()
  const hanging = source.locator('.crane-string')
  assert.equal(await hanging.getAttribute('transform'), null, 'Crane should respect reduced motion')
  await p.emulateMedia({ reducedMotion: 'no-preference' })
  await p.waitForFunction(() =>
    document.querySelector('.crane-string')?.getAttribute('transform')?.startsWith('rotate('),
  )
  await p.emulateMedia({ reducedMotion: 'reduce' })
  await p.waitForFunction(() => !document.querySelector('.crane-string')?.hasAttribute('transform'))
  const features = p.locator('#features')
  const modes = features.locator('button')
  assert.equal(await modes.count(), 5)
  for (const width of [320, 390, 760, 768, 1024, 1440]) {
    await p.setViewportSize({ width, height: 820 })
    await modes.first().click()
    await modes.first().focus()
    await p.evaluate(() => document.fonts.ready)
    for (const key of ['write', 'graph', 'files', 'study', 'ai']) {
      const current = features.locator('.story-for-' + key)
      await current.waitFor()
      await current
        .locator('img')
        .evaluateAll((imgs) => Promise.all(imgs.map((img) => img.decode())))
      assert.equal(await features.locator('[aria-pressed=true]').count(), 1)
      assert.ok(await p.evaluate(() => document.body.scrollWidth <= innerWidth))
      assert.ok(
        await current.evaluate((view) =>
          Array.from(view.querySelectorAll('.story-page')).every(
            (page) => page.scrollWidth <= page.clientWidth + 1,
          ),
        ),
        key + ' sheet overflows on ' + width,
      )
      if (key === 'ai') {
        await p.waitForFunction(() => {
          const line = document.querySelector('.story-thread path')
          const word = document.querySelector('.story-start span')
          if (!line || !word) return false
          const beginning = line.getPointAtLength(0).matrixTransform(line.getScreenCTM())
          const rect = word.getBoundingClientRect()
          return beginning.y >= rect.bottom - 0.8 && Math.abs(beginning.x - rect.left) < 4
        })
      }
      await p.keyboard.press('ArrowRight')
    }
    await features.locator('.story-for-write').waitFor()
  }
  console.log(
    'Keyboard navigation, the AI underline and five feature illustrations verified at 320–1440px.',
  )
  const shelf = p.locator('#templates .shelf')
  const leaf = p.locator('#templates .leaf')
  assert.equal(await shelf.locator('button').count(), 6)
  // The second number is a scrollbar that takes its room from the page.
  for (const [width, bar] of [
    [320, 0],
    [320, 17],
    [360, 0],
    [390, 17],
    [760, 0],
    [761, 17],
    [860, 0],
    [981, 0],
    [1440, 0],
  ]) {
    const where = ' at ' + width + (bar ? ' with a scrollbar' : '')
    await p.setViewportSize({ width, height: 820 })
    await p.evaluate((bar) => (document.body.style.marginRight = bar + 'px'), bar)
    await reachable(shelf.locator('button'), where, 24)
    await reachable(leaf.locator('.turner button'), where)
    await reachable(leaf.locator('.leaf-actions a'), where)
    await reachable(modes, where)
    await reachable(p.locator('.tour-caption :is(button, input, a)'), where)
    await steps(shelf, ['ArrowLeft', 'ArrowRight'], where)
    await steps(features.locator('.story-index'), ['ArrowUp', 'ArrowDown'], where)
    // The arrows and links wait where they are, whichever book is open.
    const places = new Set()
    for (let i = 0; i < 6; i++) {
      await leaf.getByRole('button', { name: 'Next template' }).click()
      places.add(
        await leaf.evaluate((el) => {
          const { top } = el.closest('section').getBoundingClientRect()
          return [...el.querySelectorAll('a, button')]
            .map((it) => Math.round(it.getBoundingClientRect().top - top))
            .join()
        }),
      )
    }
    assert.equal(places.size, 1, 'The controls beside the shelf move' + where)
  }
  await p.evaluate(() => (document.body.style.marginRight = ''))
  // The same live region stays and only its words change, or a screen reader would say nothing.
  const said = await leaf.locator('[aria-live=polite]').elementHandle()
  const before = await said.textContent()
  await leaf.getByRole('button', { name: 'Next template' }).click()
  assert.ok(await said.evaluate((el) => el.isConnected))
  assert.notEqual(await said.textContent(), before)
  // Also where motion is welcome, a choice is in its place by the next frame.
  await p.emulateMedia({ reducedMotion: 'no-preference' })
  for (const group of [shelf, features.locator('.story-index')]) {
    const [soon, later] = await group.evaluate(async (el) => {
      const buttons = [...el.querySelectorAll('button')]
      const places = () =>
        buttons.map((it) => {
          const { x, y, width, height } = it.getBoundingClientRect()
          return [x, y, width, height].map(Math.round).join()
        })
      buttons[0].click()
      await new Promise((done) => setTimeout(done, 900))
      buttons[3].click()
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
      const soon = places()
      await new Promise((done) => setTimeout(done, 900))
      return [soon, places()]
    })
    assert.deepEqual(soon, later, 'A choice still travels')
  }
  const guidePage = await browser.newPage({ viewport: { width: 360, height: 740 } })
  await guidePage.goto(base + '/uses/book-notes')
  await guidePage.locator('.sample-page').waitFor()
  assert.deepEqual(
    await guidePage
      .locator('.guide-words, .sample-page')
      .evaluateAll((nodes) =>
        nodes.map((el) => [getComputedStyle(el).opacity, el.getAnimations().length]),
      ),
    [
      ['1', 0],
      ['1', 0],
    ],
    'A guide is there without an entrance',
  )
  assert.equal(await guidePage.locator('.github-star').count(), 0)
  assert.equal(
    await guidePage.locator('.land-foot a[href="https://github.com/z4mbo/mininote"]').count(),
    1,
  )
  await guidePage.close()
  await p.emulateMedia({ reducedMotion: 'reduce' })
  console.log(
    'Shelf, features and tour controls take a finger and the arrow keys, and stay in place.',
  )
  for (const [i, item] of starters.entries()) {
    const width = [320, 390, 540, 768, 1024, 1440][i]
    await p.setViewportSize({ width, height: 820 })
    await p.getByRole('button', { name: item.name + ', mininote', exact: true }).click()
    const guide = p.locator('.leaf-actions a').last()
    assert.equal(await guide.getAttribute('href'), '/uses/' + item.slug)
    assert.ok(await p.evaluate(() => document.body.scrollWidth <= innerWidth))
    await guide.click()
    await p.locator('article').waitFor()
    assert.ok(await p.evaluate(() => document.body.scrollWidth <= innerWidth))
    const targets = await p.locator('.reading :is(a, button)').evaluateAll((nodes) =>
      nodes
        .map((el) => {
          const { left, top, right, bottom, height } = el.getBoundingClientRect()
          const alone = el.matches('.go-back, .guide-actions a, figcaption a, .page-link')
          return { name: el.textContent.trim(), alone, left, top, right, bottom, height }
        })
        .filter((box) => box.height),
    )
    assert.ok(targets.filter((it) => it.alone).length >= 5)
    for (const [i, a] of targets.entries()) {
      if (a.alone) assert.ok(a.height >= 44, a.name + ' height at ' + width)
      for (const b of targets.slice(i + 1))
        assert.ok(
          a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top,
          a.name + ' overlaps ' + b.name + ' at ' + width,
        )
    }
    if (item.slug === 'recipe-book') {
      await p.getByRole('button', { name: 'Try cooking mode' }).click()
      await p.locator('.prep-checks label').first().click()
      assert.equal(await p.locator('.prep-progress span').textContent(), '1 of 6 ready')
      if (await p.locator('.recipe-start-steps').isVisible())
        await p.locator('.recipe-start-steps').click()
      await p.locator('.recipe-start').click()
      await p.locator('.recipe-next').click()
      await p.locator('.recipe-clock').waitFor()
      await p.getByLabel('Cancel timer', { exact: true }).click()
      await p.getByRole('button', { name: 'Close cooking mode' }).click()
    }
    await p.locator('.guide-actions a').first().click()
    await p.locator('.compose').waitFor()
    assert.equal(await p.locator('#template').inputValue(), item.slug)
    assert.equal(await p.locator('.pattern-strip [aria-pressed=true]').textContent(), item.short)
    assert.ok(await p.evaluate(() => document.body.scrollWidth <= innerWidth))
    await p.keyboard.press('Escape')
    await p.goto(base + '/#templates')
    await p.locator('.prose').waitFor()
  }
  assert.deepEqual(errors, [])
  assert.deepEqual(remote, [])
  console.log(
    'Verified the six paths from the bookshelf to New note on 320–1440px screens. No automatic third-party requests.',
  )
} finally {
  await browser.close()
  if (server) {
    await new Promise((r) => server.close(r))
    await rm(dir, { recursive: true, force: true })
  }
}
