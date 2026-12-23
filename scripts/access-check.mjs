import { showSync } from './sync-demo.mjs'
import { showPassages } from './passages-demo.mjs'
import { showConnection } from './connection-demo.mjs'
import { showBlocks } from './block-demo.mjs'
import { showForm } from './template-demo.mjs'
import { showCook } from './cook-demo.mjs'
import { showProof } from './proof-demo.mjs'
import assert from 'node:assert/strict'
import { chromium } from '@playwright/test'
import { AxeBuilder } from '@axe-core/playwright'
import { preview } from 'vite'
import { mkdir, writeFile } from 'node:fs/promises'
const host = await preview({
  preview: { host: '127.0.0.1', port: 4386, strictPort: true },
  logLevel: 'error',
})
const base = host.resolvedUrls.local[0]
const browser = await chromium.launch()
const targets = {
  passages: '/app',
  passagesSelect: '/app',
  passagesReview: '/app',
  passagesEmpty: '/app',
  aiSetup: '/app?panel=ai',
  aiSetupKey: '/app?panel=ai',
  aiSetupBrowser: '/app?panel=ai',
  aiSetupChatSend: '/app?panel=ai',
  home: '/',
  download: '/?download',
  downloadCheck: '/?download',
  downloadHashes: '/?download',
  downloadFailed: '/?download',
  guide: '/uses/second-brain',
  editor: '/app',
  slash: '/app',
  slashQuery: '/app',
  slashPlus: '/app',
  slashLink: '/app',
  slashFormat: '/app',
  slashFormatAI: '/app',
  slashFormatClipping: '/app',
  slashFormatClippingNew: '/app',
  slashFormatCreate: '/app',
  slashTable: '/app',
  slashTableMore: '/app',
  slashTableDelete: '/app',
  compose: '/app?new=1',
  empty: '/app?new=1',
  recipe: '/app?new=1&template=recipe-book',
  ai: '/app?panel=ai',
  notes: '/app?panel=notes',
  search: '/app',
  aiFormFields: '/app',
  aiForm: '/app',
  aiFormChosen: '/app',
  aiFormReview: '/app',
  commands: '/app',
  commandFiltered: '/app',
  cookPrepPhone: '/app',
  cookTimerPhone: '/app',
  calendar: '/app?panel=calendar',
  daily: '/app?panel=calendar',
  dailyDefaults: '/app?panel=calendar',
  study: '/app?panel=study',
  studyAI: '/app?panel=study',
  studyFrom: '/app?panel=study',
  question: '/app?panel=study',
  answer: '/app?panel=study',
  quiz: '/app?panel=study',
  result: '/app?panel=study',
  schedule: '/app?panel=study',
  graph: '/app?panel=graph',
  sync: '/app?panel=sync',
  syncCloud: '/app?panel=sync',
  syncTo: '/app?panel=sync',
  syncToFolder: '/app?panel=sync',
  syncMerge: '/app?panel=sync',
  recall: '/app',
  outline: '/app',
  more: '/app',
  settings: '/app',
  covers: '/app',
  scan: '/app?panel=ai',
  scanDone: '/app?panel=ai',
  discover: '/app?panel=discover',
  discoverConfirm: '/app?panel=discover',
  proof: '/app',
  proofPreview: '/app',
}
const result = {}
await mkdir('artifacts', { recursive: true })
const phone = process.argv.includes('--phone')
const checks = process.argv.slice(2).filter((n) => n !== '--phone')
try {
  for (const theme of ['light', 'dark']) {
    const options = {
      reducedMotion: 'reduce',
      colorScheme: theme,
      viewport: phone ? { width: 390, height: 844 } : { width: 1290, height: 840 },
      serviceWorkers: 'block',
    }
    for (const [name, path] of Object.entries(targets)) {
      if (phone && name === 'slashPlus') continue
      if (checks.length && !checks.includes(name)) continue
      const ctx = await browser.newContext(options)
      const p = await ctx.newPage()
      p.setDefaultTimeout(2800)
      try {
        await p.goto(new URL(path, base).href)
        const study = path.endsWith('panel=study')
        if (name === 'home') {
          await p.locator('#tour').scrollIntoViewIfNeeded()
          await p.getByRole('slider', { name: 'Tour scene' }).waitFor()
        }
        if (path.startsWith('/app?new=1')) {
          // A first visit that came to write has no page yet, only the title to fill in.
          await p
            .locator('dialog.compose-note[open] input[aria-label="New note title"]:focus')
            .waitFor()
          const preset = new URL(path, base).searchParams.get('template')
          if (preset) assert.equal(await p.locator('#template').inputValue(), preset)
        } else if (!study && !['home', 'guide', 'graph'].includes(name))
          await p.locator('.prose').first().waitFor()
        if (name === 'empty') {
          await p.keyboard.press('Escape')
          await p.locator('dialog').waitFor({ state: 'detached' })
          // These words stand here only while the notebook holds no note at all.
          await p
            .locator('.empty-work')
            .getByText('Create your first note or open a folder of Markdown files.')
            .waitFor()
        }
        if (name.startsWith('download')) {
          await p.locator('.download-row a').first().waitFor()
          if (name !== 'download') await p.getByRole('button', { name: 'Check a download' }).click()
          if (name === 'downloadHashes') await p.locator('.hash-list summary').click()
          if (name === 'downloadFailed')
            await p.locator('.file-check input').setInputFiles({
              name: 'incomplete.exe',
              mimeType: 'application/octet-stream',
              buffer: Buffer.from('test'),
            })
        }
        if (name.startsWith('discover')) {
          await p.locator('.related-spread').waitFor()
          if (name === 'discoverConfirm')
            await p.getByRole('button', { name: 'Link notes', exact: true }).click()
        }
        if (name === 'outline') {
          await p.keyboard.press('Control+Alt+o')
          await p.locator('.outline-nav').waitFor()
        }
        if (name.startsWith('scan')) {
          await p.getByRole('button', { name: 'Commands', exact: true }).click()
          await p.getByText('Find connections', { exact: true }).click()
          await p.getByText('Find keywords', { exact: true }).click()
          await p.locator('.term-list').waitFor()
          if (name === 'scan') await p.locator('.term summary').first().click()
          else {
            await p.getByRole('button', { name: 'Create and link 4 notes' }).click()
            await p.locator('.connected-list').waitFor()
          }
        }
        if (name.startsWith('passages')) await showPassages(p, name)
        if (name.startsWith('aiSetup')) await showConnection(p, name)
        if (name.startsWith('slash')) await showBlocks(p, name)
        if (name.startsWith('sync')) await showSync(p, name)
        if (name.startsWith('aiForm')) await showForm(p, name, phone ? 390 : 1290)
        if (name.startsWith('cook')) await showCook(p, name, phone ? 390 : 1290)
        if (name.startsWith('proof')) await showProof(p, name)
        if (path.endsWith('panel=calendar')) await p.locator('.calendar-agenda').waitFor()
        if (name === 'daily') await p.getByText('Write an entry').click()
        if (name === 'dailyDefaults') await p.getByLabel('Daily note settings').click()
        if (name === 'graph') await p.locator('.graph-canvas').waitFor()
        if (study) await p.locator('.study-library').waitFor()
        if (name === 'schedule') await p.getByRole('button', { name: 'Review schedule' }).click()
        if (name === 'answer' || name === 'question') {
          await p.locator('.deck-start').first().click()
          if (name === 'answer') await p.locator('.study-card').click()
        }
        if (name === 'studyAI' || name === 'studyFrom') {
          await p.locator('.deck-start').last().click()
          await p.locator('.choice').first().click()
          await p.locator(name === 'studyAI' ? '.study-explain' : '.study-source').click()
          await p.locator(name === 'studyAI' ? '.help-passage' : '.reading-content mark').waitFor()
        }
        if (name === 'quiz' || name === 'result') {
          await p.locator('.deck-start').last().click()
          await p.locator('.choice').first().click()
          if (name === 'result') {
            for (let i = 0; i < 2; i++) {
              await p.locator('.explanation button').click()
              await p.locator('.choice').first().click()
            }
            await p.locator('.explanation button').click()
          }
        }
        if (name === 'search') await p.keyboard.press('Control+k')
        if (name === 'commands' || name === 'commandFiltered') {
          await p.keyboard.press('Control+p')
          await p.getByLabel('Search commands').waitFor()
          if (name === 'commandFiltered') await p.getByLabel('Search commands').fill('recipe')
        }
        if (name === 'recall') {
          await p.keyboard.press('Control+Shift+j')
          await p.getByLabel('Ask your vault', { exact: true }).fill('Kyoto camera')
          await p.keyboard.press('Enter')
        }
        if (name === 'more') await p.getByRole('button', { name: 'Note options' }).click()
        if (name === 'settings') await p.keyboard.press('Control+,')
        if (name === 'covers') await p.locator('.note-cover').first().click()
        await p.evaluate(() => document.fonts.ready)
        await p.waitForTimeout(100)
        const findings = await new AxeBuilder({ page: p })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
          .analyze()
        const list = findings.violations.map((v) => ({
          id: v.id,
          impact: v.impact,
          count: v.nodes.length,
          items: v.nodes.map((n) => [
            n.target.join(','),
            n.html.slice(0, 95),
            n.failureSummary?.slice(0, 210),
          ]),
        }))
        result[theme + '-' + name] = list
        if (list.length) process.exitCode = 1
        console.log(theme, name, list.map((v) => v.id + '(' + v.count + ')').join(' ') || 'pass')
      } catch (e) {
        process.exitCode = 1
        console.log(name, e.message.slice(0, 158))
      } finally {
        await ctx.close()
      }
    }
  }
  await writeFile(
    phone ? 'artifacts/access-phone.json' : 'artifacts/access-report.json',
    JSON.stringify(result, null, 2),
  )
} finally {
  await browser.close()
  await host.close()
}
