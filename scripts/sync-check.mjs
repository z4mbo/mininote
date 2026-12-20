import { chromium, expect } from '@playwright/test'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { once } from 'node:events'
import { makeServer, generateKey } from '../server/index.mjs'
import { digest } from '../server/protocol.mjs'
import { preview } from 'vite'

const cloud = process.argv.includes('--cloud')
const browser = await chromium.launch()
const folder = await mkdtemp(path.join(os.tmpdir(), 'mininote-two-client-'))
const key = cloud ? (await readFile('artifacts/sync-test.key', 'utf8')).trim() : generateKey()
const site = cloud
  ? null
  : await preview({
      preview: { host: '127.0.0.1', port: 4388, strictPort: false },
      logLevel: 'error',
    })
const base = cloud ? 'https://mininote.imbored.fun' : new URL(site.resolvedUrls.local[0]).origin
const server = cloud ? null : await makeServer({ hash: digest(key), folder, origins: [base] })
if (server) {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
}
const remote = cloud ? base : 'http://127.0.0.1:' + server.address().port
const errs = []
const wait = { timeout: 32000 }
const prefix = 'Alpine notebook ' + Date.now()
async function device() {
  const p = await browser.newPage({ reducedMotion: 'reduce' })
  p.on('pageerror', (e) => errs.push(e.message))
  p.on('response', (r) => {
    if (r.status() >= 400 && r.url().includes('/api/'))
      console.log('API', new URL(r.url()).pathname, r.status())
  })
  await p.goto(base + '/app?panel=sync')
  const dialog = p.getByRole('dialog')
  if (cloud) {
    await dialog.getByRole('button', { name: 'Mininote Cloud' }).click()
    await dialog.getByRole('button', { name: 'I have a sync key' }).click()
  } else await dialog.getByLabel('Server address').fill(remote)
  await dialog.locator('input[type=password]').fill(key)
  await dialog.getByLabel('New vault name').fill('Notebook test')
  await dialog.getByRole('button', { name: 'Open vault' }).click()
  await expect(dialog).toHaveCount(0, wait)
  await synced(p)
  return p
}
async function synced(p) {
  await expect(p.locator('.sync-link')).toContainText('Synced', wait)
}
async function find(p, text) {
  await p.keyboard.press('Control+k')
  await p.getByLabel('Search notes').fill(text)
  await p.locator('.search-results strong').filter({ hasText: text }).first().click()
}
async function write(p, text) {
  if (!(await p.locator('.source').count())) await p.keyboard.press('Control+Shift+e')
  await p.locator('.source').fill(text)
  await p.keyboard.press('Escape')
}
try {
  const a = await device()
  await a.keyboard.press('Control+Shift+m')
  await a.getByLabel('New note title').fill(prefix)
  await a.getByRole('button', { name: 'Create note', exact: true }).click()
  await write(a, 'First draft')
  await a.getByLabel('Note options').click()
  await a.getByRole('button', { name: 'Add cover', exact: true }).click()
  await a.locator('dialog input[type=file]').setInputFiles('public/hero.webp')
  await a.locator('.cover-sample img[src^="blob"]').waitFor()
  await a.getByRole('button', { name: 'Use cover' }).click()
  await synced(a)
  if (!cloud)
    await expect(await readFile(path.join(folder, prefix + '.md'), 'utf8')).toBe('First draft')
  console.log('Saved Markdown with a personal cover')
  const b = await device()
  await find(b, prefix)
  await expect(b.locator('.prose')).toContainText('First draft', wait)
  await b.locator('.wash-cover img[src^="blob"]').evaluate((img) => img.decode())
  await b.context().setOffline(true)
  await write(b, 'Offline version')
  await write(a, 'Online version')
  await synced(a)
  await b.context().setOffline(false)
  await synced(b)
  await b.keyboard.press('Control+k')
  await b.getByLabel('Search notes').fill(prefix)
  await expect(b.locator('.search-results strong')).toHaveCount(2, wait)
  await expect(b.locator('.search-results')).toContainText('conflict')
  console.log('Second device preserved both offline and online edits')
  await a.reload()
  await synced(a)
  await find(a, prefix + ' (conflict')
  await expect(a.locator('.prose')).toContainText('Offline version')
  await find(a, prefix)
  await expect(a.locator('.prose')).toContainText('Online version')
  await a.getByLabel('Note options').click()
  await a.getByRole('button', { name: 'Move to trash', exact: true }).click()
  await synced(a)
  await b.reload()
  await synced(b)
  await b.keyboard.press('Control+k')
  await b.getByLabel('Search notes').fill(prefix)
  await expect(b.locator('.search-results strong')).toHaveCount(1, wait)
  console.log('Reload pulled the conflict copy and propagated a deletion to the second device')
  expect(errs).toEqual([])
} finally {
  await browser.close()
  if (server) {
    server.closeAllConnections()
    await new Promise((resolve) => server.close(resolve))
  }
  if (site) await site.close()
  await rm(folder, { recursive: true, force: true })
}
