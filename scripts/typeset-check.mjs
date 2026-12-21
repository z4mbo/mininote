import assert from 'node:assert/strict'
import { chromium, firefox, webkit, expect } from '@playwright/test'
import { once } from 'node:events'
import os from 'node:os'
import path from 'node:path'
import { mkdtemp, readFile, mkdir, rm } from 'node:fs/promises'
import { makeServer, generateKey } from '../server/index.mjs'
import { digest } from '../server/protocol.mjs'
import runtime from '../src/latex/runtime.json' with { type: 'json' }

const flags = new Set(process.argv.slice(2))
const live = flags.has('--live')
const engine = flags.has('--webkit') ? webkit : flags.has('--firefox') ? firefox : chromium
const download = flags.has('--download')
const folder = await mkdtemp(path.join(os.tmpdir(), 'mn-typeset-'))
const server = live ? null : await makeServer({ folder, hash: digest(generateKey()) })
if (server) {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
}
const base = live ? 'https://mininote.imbored.fun' : 'http://127.0.0.1:' + server.address().port
const browser = await engine.launch()
const target = 'artifacts/screens'
await mkdir(target, { recursive: true })
const page = await browser.newPage({
  viewport: { width: 1440, height: 920 },
  reducedMotion: 'reduce',
})
page.setDefaultTimeout(7500)
const errors = []
const observed = []
page.on('requestfailed', (r) =>
  console.log('failed', r.resourceType(), r.url().slice(0, 120), r.failure()?.errorText),
)
if (flags.has('--debug'))
  page.on('response', (r) => {
    if (r.url().includes('pdf.'))
      console.log('pdf', r.url(), r.status(), r.fromServiceWorker(), r.headers()['content-type'])
  })
page.on('pageerror', (e) => errors.push(e.message.slice(0, 200)))
page.on('console', (m) => {
  if (['warning', 'error'].includes(m.type())) console.log(m.type(), m.text().slice(0, 180))
})
const button = (name) => page.getByRole('button', { name, exact: true })
const paths = Object.keys(runtime.files).map((name) => runtime.release + '/' + name)
page.on('request', (req) => {
  const u = new URL(req.url())
  if (!u.protocol.startsWith('http') || u.origin === base) return
  observed.push({ url: req.url(), method: req.method(), headers: req.headers() })
})
if (!download) {
  await page.route('https://packages.siglum.org/**', async (route) => {
    const url = route.request().url()
    if (!paths.includes(url)) return route.abort()
    const file = path.resolve('artifacts/siglum/' + url.slice(runtime.release.length + 1))
    return route.fulfill({ path: file, headers: { 'Access-Control-Allow-Origin': '*' } })
  })
}
async function capture(name, width = 1440, height = 920, dark = false) {
  if (engine !== chromium) return
  await page.setViewportSize({ width, height })
  await page.emulateMedia({ colorScheme: dark ? 'dark' : 'light' })
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(140)
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)
  await page.screenshot({ path: target + '/' + name + '.png' })
}
const paper = String.raw`\documentclass[11pt]{article}
\usepackage{amsmath,amssymb}

\title{The geometry of sound}
\author{Field notes in mathematics}
\date{}

\begin{document}
\maketitle

\section{An octave}
Shorten a vibrating string by half. The pitch
rises an octave. The two notes sound related
because every other peak lines up.

\[
  f_n = \frac{n}{2L}\sqrt{\frac{T}{\mu}}
\]

Here, $L$ is the length of the string, $T$ its
tension and $\mu$ the mass per unit length.

\section{Two strings}
Hold the tension and density constant. Compare
two strings, one twice as long as the other.
\begin{align*}
  f(2L) &= \tfrac{1}{2} f(L) \\
  f(L/2) &= 2 f(L)
\end{align*}

\newpage
\section{In the studio}
Try the same phrase on the open string and
again at the twelfth fret. Listen for the
common harmonics.
\end{document}
`
const sheet = page.locator('.print-sheet canvas')
async function waitForPaper() {
  await page
    .locator('.print-sheet canvas,.print-failure,.print-error')
    .first()
    .waitFor({ timeout: download ? 95000 : 20000 })
  if (!(await sheet.count()))
    throw Error((await page.locator('.typeset').innerText()).slice(0, 650))
  await expect(page.locator('.typeset footer')).toContainText('Typeset locally')
}
try {
  await page.goto(base + '/app')
  await expect(page.locator('.paper .prose')).toBeVisible()
  await page.waitForFunction(
    () => navigator.serviceWorker.controller?.state === 'activated',
    null,
    { timeout: 35000 },
  )
  await page.keyboard.press('Control+Shift+m')
  await page.getByLabel('New note title').fill('The geometry of sound')
  await page.getByLabel('File format').selectOption('.tex')
  await button('Create document').click()
  const source = page.getByLabel('LaTeX source', { exact: true })
  await expect(source).toHaveValue(/\\documentclass/)
  await source.fill(paper)
  await button('Typeset PDF').click()
  await expect(page.locator('.print-empty .primary')).toBeVisible()
  assert.equal(observed.length, 0)
  await capture('texStart')
  await capture('texStartPhone', 390, 816)
  await page.setViewportSize({ width: 1440, height: 920 })
  await page.locator('.print-empty .primary').click()
  await waitForPaper()
  assert.deepEqual(observed.map((r) => r.url).sort(), [...paths].sort())
  for (const req of observed) {
    assert.equal(req.method, 'GET')
    assert.ok(!req.headers.referer)
    assert.ok(!req.headers.cookie)
  }
  console.log(engine.name(), 'verified', paths.length, 'pinned assets. No request until consent.')
  await expect(sheet).toHaveAttribute('aria-label', 'PDF page 1 of 2')
  await capture('typeset')
  const rect = await sheet.boundingBox()
  await page.mouse.move(rect.x + rect.width * 0.19, rect.y + rect.height * 0.232)
  await expect(page.locator('.print-line')).toHaveText(/Line 1[23]/)
  await page.mouse.down()
  await page.mouse.up()
  await expect
    .poll(() => source.evaluate((el) => el.value.slice(el.selectionStart, el.selectionEnd)))
    .toMatch(/vibrating|string|octave/)
  await capture('typesetPoint', 1440, 920)
  await page.mouse.move(2, 2)
  await page
    .locator('.document-scroll')
    .evaluate((el) => el.scrollTo({ top: 0, behavior: 'instant' }))
  await source.evaluate((el) => {
    el.setSelectionRange(0, 0)
    el.blur()
  })
  await capture('typesetDark', 1270, 810, true)
  await capture('typesetPhone', 390, 844)
  await capture('typesetSmall', 320, 602)
  await button('Next PDF page').click()
  await expect(sheet).toHaveAttribute('aria-label', 'PDF page 2 of 2')
  await button('Zoom PDF in').click()
  await expect(button('125%')).toBeVisible()
  const pending = page.waitForEvent('download')
  await button('Download PDF').click()
  const pdf = await pending
  assert.equal(pdf.suggestedFilename(), 'The geometry of sound.pdf')
  const data = await readFile(await pdf.path())
  assert.equal(data.subarray(0, 5).toString(), '%PDF-')
  assert.ok(data.length > 10000)
  console.log('Verified 2 pages, zoom, and PDF export of', data.length, 'bytes.')
  await page.setViewportSize({ width: 1440, height: 920 })
  await source.fill(paper.replace('An octave', String.raw`\notarealcommand`))
  await expect(button('Download PDF')).toBeDisabled()
  await button('Recompile').click()
  await expect(page.locator('.print-failure')).toBeVisible({ timeout: 17000 })
  await capture('typesetError', 1320, 840)
  const go = page.locator('.print-failure button')
  console.log((await page.locator('.print-failure').innerText()).slice(0, 130))
  await go.click()
  await expect
    .poll(() => source.evaluate((el) => el.value.slice(el.selectionStart, el.selectionEnd)))
    .toContain('notarealcommand')
  await source.fill(paper)
  await button('Close PDF').click()
  await page.keyboard.press('Control+s')
  await expect(page.getByText('Saved', { exact: true }).first()).toBeVisible()
  await page.evaluate(async () => {
    if ('serviceWorker' in navigator) await navigator.serviceWorker.ready
  })
  if (flags.has('--debug'))
    console.log(
      'cached',
      await page.evaluate(async () => {
        const name = (await caches.keys()).find((n) => n.startsWith('mininote-editor'))
        return (await (await caches.open(name)).keys())
          .map((q) => q.url)
          .filter((u) => u.includes('pdf'))
      }),
    )
  await page.unrouteAll({ behavior: 'wait' })
  await page.context().setOffline(true)
  await page.reload()
  await expect(source).toHaveValue(paper)
  await button('Typeset PDF').click()
  await button('Compile').click()
  await waitForPaper()
  await source.fill(paper.replace('amsmath,amssymb', 'notinthislocalbundle'))
  await button('Recompile').click()
  await expect(page.locator('.print-failure')).toBeVisible({ timeout: 16000 })
  assert.equal(observed.length, paths.length)
  console.log('Offline restart, compile and missing package without external lookup verified.')
  await button('pdfLaTeX').click()
  await page.getByRole('button', { name: /Remove offline engine/ }).click()
  await expect(page.getByRole('button', { name: /Download & compile/ })).toBeVisible()
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  if (server) server.close()
  await rm(folder, { recursive: true, force: true })
}
