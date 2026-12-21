// Optional integration test. Uses synthetic accounts and a configured passkey origin.
import { chromium, expect } from '@playwright/test'
import { pasta } from '../src/landing/pasta.ts'
import { AxeBuilder } from '@axe-core/playwright'
import { mkdir } from 'node:fs/promises'
import assert from 'node:assert/strict'
const origin = process.env.MININOTE_PREVIEW ?? 'http://localhost:1420'
if (!/^https:\/\/[^/]+$|^http:\/\/localhost:\d+$/.test(origin))
  throw Error('Use the configured passkey origin.')
const folder = 'artifacts/screens'
await mkdir(folder, { recursive: true })
const browser = await chromium.launch()
const device = { width: 1360, height: 840 }
const id = Date.now().toString(36).slice(-4)
const ownerName = 'emi' + id,
  editorName = 'leo' + id
const errors = []
async function devicePage(name, auth = true) {
  const context = await browser.newContext({ viewport: device })
  const p = await context.newPage()
  if (auth) {
    const client = await context.newCDPSession(p)
    await client.send('WebAuthn.enable')
    await client.send('WebAuthn.addVirtualAuthenticator', {
      options: {
        protocol: 'ctap2',
        transport: 'internal',
        hasResidentKey: true,
        hasUserVerification: true,
        isUserVerified: true,
        automaticPresenceSimulation: true,
      },
    })
  }
  p.setDefaultTimeout(9500)
  p.on('pageerror', (err) => {
    errors.push(err.message)
    console.error(name, 'browser error', err.message.slice(0, 200))
  })
  p.on('console', (m) => {
    if (m.type() === 'error')
      console.log(
        name,
        m
          .text()
          .replace(/[0-9a-f]{48,}/g, '…')
          .slice(0, 320),
      )
  })
  // Use an in-memory clipboard for the test. Keep invitation URLs out of logs.
  await p.addInitScript(() =>
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (text) => {
          window.copied = text
        },
      },
    }),
  )
  return p
}
async function shot(p, n) {
  await p.evaluate(() => document.fonts.ready)
  await p.waitForTimeout(330)
  await p.screenshot({ path: folder + '/' + n + '.png' })
  if (process.argv.includes('--access') && !n.startsWith('shareFail')) {
    const narrow = await p.evaluate(
      () =>
        document.documentElement.scrollWidth > innerWidth ||
        [...document.querySelectorAll('.copy-view,.share-dialog,.copy-commit,.copy-scroll')].some(
          (el) => el.scrollWidth > el.clientWidth + 1,
        ),
    )
    if (narrow) errors.push(n + ' overflow')
    const report = await new AxeBuilder({ page: p })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
      .analyze()
    for (const finding of report.violations) {
      const where = finding.nodes[0].target
        .join(',')
        .replace(/[0-9a-f]{24,}/g, '…')
        .slice(-90)
      const msg = n + ' ' + finding.id + ' ' + where
      console.log(msg)
      errors.push(msg)
    }
  }
}
const btn = (p, name) => p.getByRole('button', { name, exact: true })
async function sign(p, name) {
  await p.getByLabel('Username', { exact: true }).fill(name)
  await btn(p, 'Continue with a passkey').click()
  await p.locator('.share-login').waitFor({ state: 'hidden', timeout: 14500 })
}
const [a, b, c] = await Promise.all([
  devicePage('owner'),
  devicePage('member'),
  devicePage('anonymous', false),
])
let room, publication
const sentPrivate = []
a.on('websocket', (socket) =>
  socket.on('framesent', ({ payload }) => {
    if (/PRIVATE_MARKER|HIDDEN_FOLDER|hidden-file-name/.test(String(payload)))
      sentPrivate.push('private material left the editor')
  }),
)
try {
  await a.goto(origin + '/app')
  await a.locator('.paper .prose').waitFor()
  await a.keyboard.press('Control+Shift+e')
  const md = a.locator('.paper textarea.source')
  await md.fill(
    (await md.inputValue()) +
      '\n\nSee [`read()`](https://example.com) and *`write()`*.' +
      '\n\nA detour %%PRIVATE_MARKER%% to [[HIDDEN_FOLDER/Trail|the hillside]].\n\n![Hike](HIDDEN_FOLDER/hidden-file-name.png)',
  )
  await a.keyboard.press('Control+Shift+e')
  await expect(a.locator('.paper .prose a code')).toContainText('read()')
  const openShare = async () => {
    await a.keyboard.press('Control+Alt+s')
    await a.locator('.share-dialog').waitFor()
  }
  await openShare()
  await a.locator('.share-login').waitFor()
  await shot(a, 'share')
  await sign(a, ownerName)
  await btn(a, 'Review public copy').waitFor()
  await shot(a, 'shareAfter')
  await btn(a, 'Review public copy').click()
  await expect(a.locator('.copy-view .draft-page')).toContainText('the hillside')
  await shot(a, 'copyReview')
  await a.setViewportSize({ width: 390, height: 844 })
  await shot(a, 'copyPhone')
  await btn(a, 'Edit copy').click()
  const payload = a.getByLabel('Copy source')
  await expect(payload).not.toHaveValue(/PRIVATE_MARKER|HIDDEN_FOLDER|hidden-file-name/)
  const publicName = a.getByLabel('Title', { exact: true })
  await publicName.fill('A morning in Kyoto')
  await payload.fill(
    (await payload.inputValue())
      .replace('the hillside', 'the footpath')
      .replace('#travel #japan', ''),
  )
  await shot(a, 'copyEditPhone')
  await a.setViewportSize(device)
  await shot(a, 'copyEdit')
  await btn(a, 'Review copy').click()
  await btn(a, 'Publish note').click()
  const link = a.getByRole('link', { name: 'Read page' })
  await link.waitFor()
  publication = await link.getAttribute('href')
  assert.match(publication, /\/s\/[a-f0-9]{64}$/)
  await c.goto(publication)
  await expect(c.locator('.public-page .prose')).toContainText('Philosopher', { timeout: 9500 })
  await expect(c.locator('h1')).toHaveText('A morning in Kyoto')
  await expect(c.locator('.public-page .prose')).toContainText('the footpath')
  await expect(c.locator('.public-page')).not.toContainText(
    /PRIVATE_MARKER|HIDDEN_FOLDER|hidden-file-name/,
  )
  assert.equal(await c.locator('[contenteditable=true]').count(), 0)
  assert.equal(await c.locator('.sidebar').count(), 0)
  await shot(a, 'published')
  await shot(c, 'reader')
  await c.setViewportSize({ width: 390, height: 844 })
  await shot(c, 'readerPhone')
  console.log('Anonymous read-only page verified')
  await btn(a, 'Close').click()
  await a.locator('.prose').first().click()
  await a.keyboard.press('Control+End')
  await a.keyboard.press('Enter')
  await a.keyboard.insertText('The ferry leaves at noon.')
  await openShare()
  await btn(a, 'Review update').click()
  const ferry = (p) =>
    p.locator('.update-row').filter({ hasText: 'The ferry leaves at noon.' }).getByRole('checkbox')
  await expect(ferry(a)).not.toBeChecked()
  await expect(a.locator('.update-row :checked')).toHaveCount(0)
  await ferry(a).check()
  await shot(a, 'copyChanges')
  await a.setViewportSize({ width: 390, height: 844 })
  await a.emulateMedia({ colorScheme: 'dark' })
  await shot(a, 'copyChangesDark')
  await a.emulateMedia({ colorScheme: 'light' })
  await a.setViewportSize(device)
  await btn(a, 'Review copy').click()
  await expect(a.locator('.copy-view .draft-page')).toContainText('the footpath')
  await expect(a.locator('.copy-view .draft-page')).not.toContainText('#travel')
  await expect(c.locator('.prose')).not.toContainText('The ferry leaves at noon.')
  const parallel = await a.context().newPage()
  parallel.setDefaultTimeout(7500)
  await parallel.goto(origin + '/app?panel=share')
  await btn(parallel, 'Review update').click()
  await ferry(parallel).check()
  await btn(parallel, 'Review copy').click()
  await expect(btn(parallel, 'Update copy')).toBeEnabled()
  await btn(a, 'Update copy').click()
  await expect(c.locator('.prose')).toContainText('The ferry leaves at noon.')
  await expect(c.locator('h1')).toHaveText('A morning in Kyoto')
  await expect(c.locator('.prose')).not.toContainText(/the hillside|#travel/)
  await expect(btn(parallel, 'Update copy')).toBeDisabled()
  await parallel.close()
  console.log(
    'Selective publishing kept the public title and previous edits and blocked a stale second window',
  )
  await btn(a, 'Review update').click()
  await btn(a, 'Review copy').click()
  await btn(a, 'Edit copy').click()
  await publicName.fill('Spaghetti al limone')
  await payload.fill(pasta)
  await btn(a, 'Review copy').click()
  await btn(a, 'Update copy').click()
  await btn(c, 'Cook this recipe').waitFor()
  await shot(c, 'readerRecipe')
  await btn(c, 'Cook this recipe').click()
  await c.locator('.prep-checks label').first().click()
  await expect(c.locator('.prep-progress')).toContainText('1 of 6 ready')
  await btn(c, 'Start cooking').click()
  await btn(c, 'Start timer for 9 minutes').click()
  await shot(c, 'readerCook')
  await btn(a, 'Unpublish').click()
  await btn(a, 'Turn off link').click()
  await expect(c.locator('.cook-dialog')).toHaveCount(0)
  console.log('Anonymous recipe view closed with the revoked snapshot')
  await expect(c.locator('h1')).toContainText('available')
  publication = null
  console.log('Snapshot isolation, update and live revocation verified')
  await btn(a, 'Close').click()
  await a
    .locator('.prose')
    .first()
    .evaluate((el) => el.editor.commands.undo())
  await openShare()
  await btn(a, 'Collaborate').click()
  await a.getByLabel('New workspace', { exact: true }).fill('Japan field notes')
  await btn(a, 'Review workspace copy').click()
  await expect(a.locator('.copy-view')).not.toContainText(
    /PRIVATE_MARKER|HIDDEN_FOLDER|hidden-file-name/,
  )
  await shot(a, 'copyTeam')
  await btn(a, 'Create and copy note').click()
  await a.locator('.shared-room .prose').waitFor({ timeout: 14500 })
  room = a.url()
  await expect(a.locator('.shared-room .prose')).toContainText('Philosopher')
  await expect(a.locator('.shared-room .prose')).toContainText('the hillside')
  await expect(a.locator('.shared-room .prose')).not.toContainText(
    /PRIVATE_MARKER|HIDDEN_FOLDER|hidden-file-name/,
  )
  assert.deepEqual(sentPrivate, [])
  console.log('Reviewed public and live copies contain no original hidden paths or comments')
  await btn(a, 'Invite').click()
  await btn(a, 'Create invite link').click()
  await btn(a, 'Copy invitation').click()
  const url = await a.evaluate(() => window.copied)
  assert.match(url, /\/app\/join#[a-f0-9]{64}$/)
  await shot(a, 'invite')
  await btn(a, 'Close').click()
  await b.goto(room)
  await sign(b, editorName)
  await expect(b.locator('h1')).toContainText('unavailable')
  console.log('Non-member cannot open a shared workspace')
  await b.goto(url)
  await btn(b, 'Join as ' + editorName).click()
  await b.locator('.shared-room .prose').waitFor()
  await expect(a.locator('.peer-list .peer-avatar')).toHaveCount(1)
  const body = (p) => p.locator('.shared-room .prose')
  const atStart = (p, text) =>
    body(p).evaluate(
      (el, text) => el.editor.chain().setTextSelection(1).insertContent(text).run(),
      text,
    )
  await Promise.all([atStart(a, 'Day one. '), atStart(b, 'April in Japan. ')])
  for (const p of [a, b]) {
    await expect(body(p)).toContainText('Day one.', { timeout: 8000 })
    await expect(body(p)).toContainText('April in Japan.', { timeout: 8000 })
  }
  const content = (p) => body(p).evaluate((el) => el.editor.getMarkdown())
  assert.equal(await content(a), await content(b))
  await expect(body(b).locator('a code')).toContainText('read()')
  await expect(body(b).locator('em code')).toContainText('write()')
  await a.bringToFront()
  await body(a).evaluate((el) =>
    el.editor.chain().focus().setTextSelection({ from: 26, to: 46 }).run(),
  )
  await expect(body(b).locator('.co-selection')).toHaveCount(1)
  await shot(b, 'coedit')
  await b.setViewportSize({ width: 390, height: 844 })
  await shot(b, 'coeditPhone')
  await b.setViewportSize(device)
  await b.reload()
  await expect(body(b)).toContainText('Day one.')
  await expect(body(b)).toContainText('April in Japan.')
  console.log('Concurrent insertion, selection and refresh verified')
  await b.getByRole('button', { name: new RegExp('^Follow ' + ownerName) }).click()
  await btn(b, 'Following ' + ownerName + ' · Stop following').waitFor()
  await shot(b, 'following')
  await btn(a, 'Workspace options').click()
  await btn(a, 'New page').click()
  await expect(a.getByLabel('Shared page title')).toHaveValue('Untitled')
  await a.getByLabel('Shared page title').fill('Stationery shops')
  await a.keyboard.press('Enter')
  await expect(body(a)).toBeFocused()
  await a.keyboard.type('Fountain pens')
  await expect(body(a)).toContainText('Fountain pens')
  await expect(body(b)).toContainText('Fountain pens', { timeout: 8000 })
  await btn(b, 'Following ' + ownerName + ' · Stop following').click()
  await btn(b, 'Japan field notes').click()
  await btn(b, 'Kyoto in spring').click()
  await expect(body(b)).toContainText('April in Japan.')
  console.log('Following a collaborator across pages verified')
  await btn(a, 'Invite').click()
  await btn(a, 'Remove ' + editorName).click()
  await btn(a, 'Remove').click()
  await btn(a, 'Create invite link').waitFor()
  await expect(b.locator('h1')).toContainText('unavailable')
  await b.goto(url)
  await btn(b, 'Join as ' + editorName).click()
  await expect(b.getByRole('alert')).toContainText('turned off')
  await btn(a, 'Close').click()
  console.log('Live page creation, removal and old invitation rejection verified')
  await btn(a, 'Workspace options').click()
  await btn(a, 'Delete workspace').click()
  await a.locator('dialog input').fill('Japan field notes')
  await btn(a, 'Delete workspace').click()
  await a.locator('.shared-index').waitFor()
  room = null
  await btn(a, '@' + ownerName).click()
  await btn(a, 'Sign out').click()
  // The virtual authenticator may accept a conditional request without a click.
  await a.locator('.share-login').waitFor()
  await a.waitForTimeout(650)
  if (await a.locator('.share-login').isVisible()) await sign(a, ownerName)
  await a.locator('.shared-index').waitFor()
  assert.equal(await a.locator('.hub-group .share-option').count(), 0)
  if (errors.length)
    console.log(
      'Verification issues',
      errors.map((e) => e.replace(/[0-9a-f]{24,}/g, '…').slice(0, 125)),
    )
  assert.equal(errors.length, 0)
  console.log('Clean workspace removal and returning passkey verified')
} catch (error) {
  for (const [name, page] of Object.entries({ a, b, c })) {
    try {
      await shot(page, 'shareFail' + name)
      console.log(name, (await page.locator('body').innerText()).slice(-400))
    } catch {}
  }
  throw error
} finally {
  if (room || publication) {
    // Remove only synthetic objects created through this script's isolated owner.
    try {
      if (room) {
        await a.goto(room)
        await btn(a, 'Workspace options').click()
        await btn(a, 'Delete workspace').click()
        await a.locator('dialog input').fill('Japan field notes')
        await btn(a, 'Delete workspace').click()
        await a.locator('.shared-index').waitFor()
      }
      if (publication) {
        await a.goto(origin + '/app/shared')
        await btn(a, 'Unpublish').click()
        await btn(a, 'Turn off link').click()
        await a.locator('dialog').waitFor({ state: 'hidden' })
      }
    } catch {
      console.error('Check fixture cleanup.')
    }
  }
  await browser.close()
}
