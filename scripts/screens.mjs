import { preview } from 'vite'
import { chromium, webkit } from '@playwright/test'
import { mkdir } from 'node:fs/promises'

const external = process.env.MININOTE_PREVIEW
const host = external
  ? null
  : await preview({
      preview: { host: '127.0.0.1', port: 4388, strictPort: false },
      logLevel: 'error',
    })
const base = external ?? host.resolvedUrls.local[0]
const browser = await (process.env.WEBKIT ? webkit : chromium).launch()
await mkdir('artifacts/screens', { recursive: true })
const scenes = {
  spring: [1440, 940, '/'],
  evening: [1440, 760, '/'],
  smallEvening: [390, 705, '/'],
  breeze: [390, 840, '/'],
  home: [1440, 920, '/'],
  small: [1280, 800, '/'],
  phone: [390, 844, '/'],
  tablet: [820, 1030, '/'],
  ai: [1440, 900, '/app?panel=ai'],
  scan: [1440, 900, '/app?panel=ai'],
  aiPhone: [390, 844, '/app?panel=ai'],
  compose: [1250, 850, '/app?new=1'],
  notes: [1360, 852, '/app?panel=notes'],
  study: [1440, 910, '/app?panel=study'],
  studyCard: [1320, 870, '/app?panel=study'],
  coverStudio: [1360, 911, '/app'],
  museum: [1320, 900, '/app'],
  museumPhone: [390, 844, '/app'],
  wave: [1370, 860, '/app'],
  wash: [1440, 885, '/app'],
  dock: [1440, 900, '/app'],
  dockPhone: [390, 844, '/app'],
  dockDark: [1280, 830, '/app'],
  more: [1350, 840, '/app'],
  morePhone: [390, 844, '/app'],
  sync: [1320, 895, '/app?panel=sync'],
  syncPhone: [390, 844, '/app?panel=sync'],
  app: [1440, 900, '/app'],
  mobile: [390, 844, '/app'],
  dark: [1260, 820, '/app'],
  graphHover: [1320, 866, '/app?panel=graph'],
  graphNearby: [1270, 860, '/app?panel=graph'],
  graphTags: [1320, 855, '/app?panel=graph'],
  graph: [1280, 820, '/app?panel=graph'],
  graphDark: [1320, 840, '/app?panel=graph'],
  graphPhone: [390, 844, '/app?panel=graph'],
  features: [1320, 940, '/#features'],
  full: [1320, 940, '/'],
}
try {
  for (const name of process.argv.length > 2 ? process.argv.slice(2) : Object.keys(scenes)) {
    const [width, height, path] = scenes[name]
    const motion = ['spring', 'breeze', 'evening', 'smallEvening'].includes(name)
    const page = await browser.newPage({
      viewport: { width, height },
      reducedMotion: motion ? 'no-preference' : 'reduce',
      colorScheme: name === 'dark' || name.endsWith('Dark') ? 'dark' : 'light',
    })
    page.on('pageerror', (e) => console.error(name, e.message))
    page.on('console', (m) => {
      if (['warning', 'error'].includes(m.type())) console.log(name, m.text().slice(0, 240))
    })
    await page.goto(new URL(path, base).href)
    await page
      .locator(
        name.startsWith('graph')
          ? '.graph-canvas'
          : name.startsWith('study')
            ? '.study-view'
            : '.prose',
      )
      .waitFor({ timeout: 8000 })
    await page.evaluate(async () => {
      await document.fonts.ready
      await Promise.all([...document.images].map((img) => img.decode().catch(() => {})))
    })
    if (['ai', 'aiPhone', 'scan'].includes(name)) await page.locator('.ai-actions').waitFor()
    if (['coverStudio', 'museum', 'museumPhone', 'wave', 'wash'].includes(name)) {
      await page.getByLabel('Choose a cover').first().click()
      if (name.startsWith('museum') || name === 'wave')
        await page.getByRole('button', { name: 'Museum', exact: true }).click()
      if (['wave', 'wash'].includes(name)) {
        await page
          .getByText(name === 'wash' ? 'Aurora' : 'The Great Wave', { exact: true })
          .first()
          .click()
        await page.getByRole('button', { name: 'Use cover' }).click()
        if (name === 'wave') await page.locator('.wash-cover img').evaluate((img) => img.decode())
      }
      await page.waitForTimeout(360)
    }
    if (name === 'graphHover') await page.getByLabel('Open Travel photography').hover()
    if (name === 'graphTags') await page.getByRole('button', { name: 'Tags', exact: true }).click()
    if (name === 'graphNearby') await page.getByRole('button', { name: 'This note' }).click()
    if (name.startsWith('more')) await page.getByLabel('Note options').click()
    if (name === 'scan') {
      await page.getByText('Find connections', { exact: true }).click()
      await page.getByLabel('AI instructions').fill('Fushimi Inari, Hōnen-in, Portra 400')
      await page.getByText('Find keywords', { exact: true }).click()
      await page.locator('.term-list').waitFor()
    }
    if (name.startsWith('study')) await page.locator('.study-library').waitFor()
    if (name === 'studyCard')
      await page.locator('.deck-row').first().getByRole('button').first().click()
    if (motion) {
      if (name.toLowerCase().includes('evening'))
        await page.evaluate(() =>
          window.scrollTo({ top: document.body.scrollHeight, behavior: 'instant' }),
        )
      await page.mouse.move(width * 0.82, height * 0.45)
      await page.waitForTimeout(2100)
    }
    if (name === 'full')
      await page.evaluate(() =>
        document.querySelectorAll('.reveal').forEach((el) => el.classList.add('visible')),
      )
    await page.waitForTimeout(140)
    if (name === 'dock')
      await page.locator('.writing-dock').evaluate((e) => {
        const rect = e.getBoundingClientRect()
        e.dataset.clip = JSON.stringify({
          x: rect.left - 41,
          y: rect.top - 20,
          width: rect.width + 82,
          height: rect.height + 39,
        })
      })
    if (name === 'dock')
      await page.screenshot({
        path: 'artifacts/screens/dockDetail.png',
        clip: JSON.parse(await page.locator('.writing-dock').getAttribute('data-clip')),
        animations: 'disabled',
      })
    await page.screenshot({
      path: 'artifacts/screens/' + name + '.png',
      fullPage: name === 'full',
      animations: 'disabled',
    })
    console.log(
      name,
      await page.evaluate(() => ({
        xOverflow: document.body.scrollWidth - innerWidth,
        body: document.querySelector('.prose')?.textContent?.slice(0, 28),
        top: document.querySelector('.note-title')?.getBoundingClientRect().top,
      })),
    )
    await page.close()
  }
} finally {
  await browser.close()
  if (host) await host.close()
}
