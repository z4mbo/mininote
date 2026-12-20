import { chromium } from '@playwright/test'
import { preview } from 'vite'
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
} finally {
  await browser.close()
  await site.close()
}
