import { preview } from 'vite'
import { chromium } from '@playwright/test'
import { strict as assert } from 'node:assert'
import { mkdir } from 'node:fs/promises'

// Dedicated, empty profile on an ephemeral localhost server. Never seed the user's vault.
const host = await preview({
  preview: { host: '127.0.0.1', port: 4387, strictPort: false },
  logLevel: 'error',
})
const browser = await chromium.launch()
const p = await browser.newPage({ viewport: { width: 1360, height: 855 }, reducedMotion: 'reduce' })
p.setDefaultTimeout(7500)
const failures = []
p.on('pageerror', (err) => failures.push(err.message))
await mkdir('artifacts/screens', { recursive: true })
const results = {}
async function timed(label, action) {
  const before = performance.now()
  await action()
  await p.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
  )
  results[label] = Math.round(performance.now() - before)
}
try {
  await p.goto(host.resolvedUrls.local[0] + 'app')
  await p.locator('.prose').waitFor()
  await p.evaluate(async (flat) => {
    const db = await new Promise((ok, no) => {
      const req = indexedDB.open('mininote')
      req.onsuccess = () => ok(req.result)
      req.onerror = () => no(req.error)
    })
    const vault = {
      id: 'synthetic',
      name: 'Field notes',
      kind: 'browser',
      folders: [],
      selected: 'item-1000',
    }
    const tx = db.transaction(['vaults', 'notes', 'settings'], 'readwrite')
    tx.objectStore('vaults').put(vault)
    tx.objectStore('settings').put(vault.id, 'lastVault')
    const notes = tx.objectStore('notes')
    const topics = [
      'Zoology',
      'Cartography',
      'Geography',
      'History',
      'Physics',
      'Oceans',
      'Photography',
      'Cities',
    ]
    const sentence =
      'A page of observations from the field, following the tides and the changing light. '
    for (let i = 0; i < 4000; i++) {
      const folder = topics[i % 8]
      const text =
        'Observations for ' +
        folder +
        '. See [[Field study ' +
        ((i + 8) % 4000) +
        ']] and [[Field study ' +
        ((i + 23) % 4000) +
        ']].\n\n' +
        sentence.repeat(12) +
        '\n\n' +
        (i === 3981 ? 'gannet in flight\n\n' : '') +
        '#research #' +
        folder.toLowerCase() +
        ' #trip/' +
        (i % 48)
      notes.put(
        {
          text,
          id: 'item-' + i,
          modified: Date.now() - i * 60000,
          path:
            (flat ? '' : folder + '/Book ' + Math.floor(i / 160) + '/') +
            'Field study ' +
            i +
            '.md',
        },
        [vault.id, 'item-' + i],
      )
    }
    await new Promise((ok, no) => {
      tx.oncomplete = ok
      tx.onerror = () => no(tx.error)
    })
    db.close()
  }, process.argv.includes('--flat'))
  await timed('load', async () => {
    await p.reload()
    await p.locator('.prose').waitFor()
  })
  await timed('library', async () => {
    await p.keyboard.press('Control+Backslash')
    await p.locator('.sidebar').waitFor()
  })
  results.renderedRows = await p.locator('.note-row').count()
  assert.ok(results.renderedRows < 100)
  if (process.argv.includes('--flat')) {
    await p.locator('.note-row.selected').waitFor()
    await p.locator('.note-row.selected').focus()
    await p.keyboard.press('End')
    await p.waitForFunction(
      () =>
        document.activeElement?.matches('.note-row') &&
        document.activeElement?.textContent === 'Field study 3999',
    )
    await p.keyboard.press('Home')
    await p.waitForFunction(
      () =>
        document.activeElement?.matches('.note-row') &&
        document.activeElement?.textContent === 'Field study 0',
    )
  }
  await p.keyboard.press('Escape')
  await p.waitForTimeout(380)
  results.hiddenRows = await p.locator('.note-row').count()
  await timed('firstTyping', async () => {
    await p.locator('.prose').focus()
    await p.keyboard.press('End')
    await p.keyboard.type('Test entry.')
  })
  await timed('search', async () => {
    await p.keyboard.press('Control+k')
    await p.getByLabel('Search notes').fill('"gannet in flight"')
    await p.locator('.search-results strong').filter({ hasText: 'Field study 3981' }).waitFor()
  })
  await p.keyboard.press('Enter')
  assert.equal(await p.getByLabel('Note title', { exact: true }).inputValue(), 'Field study 3981')
  await timed('graph', async () => {
    await p.keyboard.press('Control+g')
    await p.locator('.graph-canvas').waitFor()
    await p.getByText('Showing 420 notes.', { exact: false }).waitFor()
  })
  await p.screenshot({ path: 'artifacts/screens/scaleGraph.png' })
  assert.deepEqual(failures, [])
} finally {
  console.log('4000 Markdown notes · milliseconds except row counts', results)
  await browser.close()
  await host.close()
}
