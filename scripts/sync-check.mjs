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
async function device(useFolder = false) {
  const p = await browser.newPage({ reducedMotion: 'reduce' })
  p.on('pageerror', (e) => errs.push(e.message))
  p.on('response', (r) => {
    if (r.status() >= 400 && r.url().includes('/api/'))
      console.log('API', new URL(r.url()).pathname, r.status())
  })
  const writes = []
  p.on('request', (req) => {
    if (req.method() === 'PUT') writes.push(new URL(req.url()).pathname)
  })
  if (useFolder)
    await p.addInitScript(() => {
      Object.defineProperty(window, 'showDirectoryPicker', {
        value: async () => {
          const root = await navigator.storage.getDirectory()
          return root.getDirectoryHandle(sessionStorage.getItem('testFolder') ?? 'Downloaded', {
            create: true,
          })
        },
      })
    })
  await p.goto(base + '/app?panel=sync')
  const dialog = p.getByRole('dialog')
  if (cloud) {
    await dialog.getByRole('button', { name: 'Mininote Cloud' }).click()
    await dialog.getByRole('button', { name: 'I have a sync key' }).click()
  } else await dialog.getByLabel('Server address').fill(remote)
  await dialog.locator('input[type=password]').fill(key)
  await dialog.getByRole('button', { name: 'Check vault' }).click()
  if (useFolder) {
    await dialog.getByRole('button', { name: 'Back' }).click()
    await expect(dialog.getByLabel('Server address')).toHaveValue(remote)
    const keys = await p.evaluate(async () => {
      const db = await new Promise((r) => {
        const task = indexedDB.open('mininote')
        task.onsuccess = () => r(task.result)
      })
      const task = db.transaction('settings').objectStore('settings').getAllKeys()
      const count = await new Promise((r) => {
        task.onsuccess = () => r(task.result.filter((k) => String(k).startsWith('key:')).length)
      })
      db.close()
      return count
    })
    expect(keys).toBe(0)
    await dialog.getByRole('button', { name: 'Check vault' }).click()
    await dialog.getByText('Keep files in a folder').click()
    const open = dialog.getByRole('button', { name: 'Open vault' })
    await expect(open).toBeDisabled()
    await p.evaluate(async () => {
      const root = await navigator.storage.getDirectory()
      const occupied = await root.getDirectoryHandle('Occupied', { create: true })
      const write = await (
        await occupied.getFileHandle('Local.md', { create: true })
      ).createWritable()
      await write.write('Keep on this machine')
      await write.close()
      sessionStorage.setItem('testFolder', 'Occupied')
    })
    const choose = dialog.getByRole('button', { name: 'Choose an empty folder' })
    await choose.click()
    await expect(dialog.getByRole('alert')).toContainText('Choose an empty folder')
    await expect(open).toBeDisabled()
    await p.evaluate(() => sessionStorage.setItem('testFolder', 'Changed'))
    await choose.click()
    await expect(open).toBeEnabled()
    await p.evaluate(async () => {
      const root = await navigator.storage.getDirectory()
      const dir = await root.getDirectoryHandle('Changed')
      await dir.getFileHandle('Last-minute note.md', { create: true })
    })
    await open.click()
    await expect(dialog.getByRole('alert')).toContainText('Choose an empty folder')
    await p.evaluate(() => sessionStorage.removeItem('testFolder'))
    await dialog.locator('.sync-folder').click()
    await expect(dialog.locator('.sync-folder')).toContainText('Downloaded')
    expect(writes).toEqual([])
    console.log(
      'Read-only preview, cancel, occupied folder and last-second file creation left credentials and uploads untouched',
    )
  } else await dialog.getByLabel('New vault name').fill('Notebook test')
  await dialog.getByRole('button', { name: 'Open vault' }).click()
  await expect(dialog).toHaveCount(0, wait)
  await synced(p)
  return p
}
async function synced(p) {
  await expect(p.locator('.side-more')).toHaveAttribute('title', /Synced/, wait)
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
  await a.keyboard.press('Control+Shift+e')
  await a.locator('.prose').click()
  await a.keyboard.press('Control+End')
  await a.keyboard.press('Enter')
  await a.getByLabel('Insert images').setInputFiles('public/art/great-wave-small.webp')
  await a.locator('.embedded-picture.loaded img').waitFor()
  await synced(a)
  if (!cloud) {
    const text = await readFile(path.join(folder, prefix + '.md'), 'utf8')
    const match = text.match(/Attachments\/mn-[a-f0-9]{64}\.webp/)
    expect(match).toBeTruthy()
    expect((await readFile(path.join(folder, match[0]))).length).toBeGreaterThan(100)
  }
  await a.keyboard.press('Control+Shift+m')
  await a.getByLabel('New note title').fill('Language practice')
  await a.getByRole('dialog').getByRole('button', { name: 'New folder', exact: true }).click()
  await a.locator('#folder').fill('Study')
  await a.getByLabel('Use this folder by default').check()
  await a.getByRole('button', { name: 'Create note', exact: true }).click()
  await write(
    a,
    '---\nmininote: flashcards\n---\n\n## One in Italian?\n\nUno\n\n## Two in Italian?\n\nDue\n',
  )
  await a.keyboard.press('Control+Shift+l')
  await a.locator('.deck-row strong').filter({ hasText: 'Language practice' }).click()
  await a.getByRole('button', { name: 'Show answer' }).click()
  await a.locator('.score-row button').filter({ hasText: 'Good' }).click()
  await expect(a.locator('.study-card')).toContainText('Two in Italian')
  await a.keyboard.press('Escape')
  await synced(a)
  await a.keyboard.press('Control+Shift+m')
  await a.getByLabel('New note title').fill('Language quiz')
  await a.getByRole('button', { name: 'Create note', exact: true }).click()
  await write(
    a,
    '---\nmininote: quiz\n---\n\n## One in Italian?\n\n- [ ] Due\n- [x] Uno\n\n> Uno means one.\n',
  )
  await a.keyboard.press('Control+Shift+l')
  await a.locator('.deck-row strong').filter({ hasText: 'Language quiz' }).click()
  await a.locator('.choice').first().click()
  await expect(a.locator('.explanation')).toContainText('Not quite.')
  await a.keyboard.press('Escape')
  await synced(a)
  await a.keyboard.press('Control+Alt+d')
  await a.getByRole('button', { name: 'Daily note settings' }).click()
  await a.getByLabel('Daily note folder').fill('Notebook/Days')
  await a.getByLabel('Daily note template').selectOption('daily-journal')
  await a.getByRole('button', { name: 'Save defaults' }).click()
  await a.locator('.calendar-agenda').waitFor()
  await a.keyboard.press('Escape')
  await synced(a)
  const b = await device(!cloud)
  if (!cloud) {
    const checked = await b.evaluate(async (name) => {
      const root = await navigator.storage.getDirectory()
      const dir = await root.getDirectoryHandle('Downloaded')
      const file = async (place, path) => (await place.getFileHandle(path)).getFile()
      const text = await (await file(dir, name + '.md')).text()
      const picture = text.match(/Attachments\/(mn-[a-f0-9]{64}\.webp)/)
      const image = await file(await dir.getDirectoryHandle('Attachments'), picture[1])
      const practice = await file(await dir.getDirectoryHandle('Study'), 'Language practice.md')
      const privateText = await (
        await file(await root.getDirectoryHandle('Occupied'), 'Local.md')
      ).text()
      return [
        text.includes('First draft'),
        image.size > 100,
        (await practice.text()).includes('Uno'),
        privateText === 'Keep on this machine',
      ]
    }, prefix)
    expect(checked).toEqual([true, true, true, true])
    console.log(
      'Second device has real Markdown, nested folders and a WebP on disk. Existing files are unchanged',
    )
  }
  await b.keyboard.press('Control+Alt+d')
  await b.getByRole('button', { name: 'Daily note settings' }).click()
  await expect(b.getByLabel('Daily note folder')).toHaveValue('Notebook/Days')
  await expect(b.getByLabel('Daily note template')).toHaveValue('daily-journal')
  await b.keyboard.press('Escape')
  await b.locator('.calendar-agenda').waitFor()
  await b.keyboard.press('Escape')
  console.log('Daily note folder and template use the same preferences on the second device')
  await b.keyboard.press('Control+Shift+m')
  await expect(b.locator('#folder')).toHaveValue('Study')
  await b.keyboard.press('Escape')
  await b.keyboard.press('Control+Shift+l')
  await expect(b.locator('.deck-row').filter({ hasText: 'Language practice' })).toContainText(
    '1 due',
  )
  await expect(b.locator('.deck-row').filter({ hasText: 'Language quiz' })).toContainText(
    '1 to revisit',
  )
  await b.getByRole('button', { name: 'Retry missed in Language quiz' }).click()
  await b.keyboard.press('b')
  await expect(b.locator('.explanation')).toContainText('Correct.')
  await b.keyboard.press('Escape')
  await synced(b)
  await b.keyboard.press('Control+Shift+l')
  await b.locator('.deck-row strong').filter({ hasText: 'Language practice' }).click()
  await expect(b.locator('.study-card')).toContainText('Two in Italian')
  await b.keyboard.press('Escape')
  console.log('Default folder and per-card schedule followed the deck to a new device')
  await find(b, prefix)
  await expect(b.locator('.prose')).toContainText('First draft', wait)
  await b.locator('.wash-cover img[src^="blob"]').evaluate((img) => img.decode())
  await b.locator('.embedded-picture.loaded img').evaluate((img) => img.decode())
  await find(a, prefix)
  for (const p of [a, b])
    await expect(p.getByLabel('Note title', { exact: true })).toHaveValue(prefix)
  await b.context().setOffline(true)
  console.log('A pasted WebP survives transfer and resolves on a new device')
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
  await a.keyboard.press('Control+Shift+l')
  await expect(a.locator('.deck-row').filter({ hasText: 'Language quiz' })).toContainText(
    '1 correct',
  )
  await expect(a.locator('.deck-row').filter({ hasText: 'Language quiz' })).not.toContainText(
    'to revisit',
  )
  await a.keyboard.press('Escape')
  console.log('A missed quiz answer synced to a second device, then its correction synced back')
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
