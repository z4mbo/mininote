import { chromium } from '@playwright/test'
import { preview } from 'vite'
import { mkdir } from 'node:fs/promises'
import { starters } from '../src/core/starters.ts'
const site = await preview({
  preview: { host: '127.0.0.1', port: 4389, strictPort: false },
  logLevel: 'error',
})
const browser = await chromium.launch()
try {
  const page = await browser.newPage({
    viewport: { width: 1200, height: 630 },
    reducedMotion: 'reduce',
  })
  await page.goto(site.resolvedUrls.local[0])
  await page.locator('.intro .painting img').evaluate((img) => img.decode())
  await page.addStyleTag({
    content:
      '.intro{height:630px}.land-head{justify-content:center;height:184px}.land-head .brand{font-size:34px}.land-head>:not(a),.hero-copy p,.demo-wrap,.hero-buttons{display:none}.hero-copy{padding-top:0}.hero-copy h1{font-size:81px}.intro .scene{height:630px;mask-image:none;padding:0}.intro .painting{left:50%;translate:-50% 0;width:1541px;mask-image:none}',
  })
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: 'public/social.png', animations: 'disabled' })
  await mkdir('public/social', { recursive: true })
  for (const item of starters) {
    await page.goto(new URL('/uses/' + item.slug, site.resolvedUrls.local[0]).href)
    await page.locator('.sample-cover img').evaluate((img) => img.decode())
    await page.addStyleTag({
      content:
        '.guide-actions,.go-back,.land-head>div,.guide-words p,.sample-content,.sample-page figcaption{display:none}.land-head{position:absolute;top:15px;left:79px}.land-head .brand{font-size:30px}.reading{width:100%}.guide-intro{padding:0 0 0 79px;height:630px;width:100%;gap:45px;grid-template-columns:1fr 1fr}.guide-words h1{font-size:78px;text-wrap:balance;margin:0}.sample-page{box-shadow:none;border-radius:0}.sample-cover{height:630px;border-radius:0;mask-image:none}.sample-cover img{object-position:center}',
    })
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({
      path: 'public/social/' + item.slug + '.jpg',
      type: 'jpeg',
      quality: 90,
      animations: 'disabled',
    })
  }
} finally {
  await browser.close()
  await site.close()
}
