/** Read-only compatibility audit. Only aggregate counts go to stdout. */
import { chromium } from '@playwright/test'
import { readFile, readdir, lstat } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { createServer } from 'vite'
const root = process.argv[2] && resolve(process.argv[2])
if (!root) throw new Error('Provide a folder containing Markdown files.')
const notes = []
async function walk(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || entry.isSymbolicLink() || entry.name === 'node_modules')
      continue
    const path = join(dir, entry.name)
    if (entry.isDirectory()) await walk(path)
    else if (entry.isFile() && /\.md$/i.test(entry.name) && (await lstat(path)).size <= 2097152)
      notes.push(await readFile(path, 'utf8'))
  }
}
await walk(root)
const host = await createServer({
  cacheDir: 'artifacts/audit-cache',
  logLevel: 'silent',
  server: { host: '127.0.0.1', port: 4318, strictPort: false, hmr: false },
})
await host.listen()
const base = new URL(host.resolvedUrls.local[0])
const browser = await chromium.launch()
try {
  const page = await browser.newPage({ serviceWorkers: 'block' })
  await page.route('**/*', (r) =>
    new URL(r.request().url()).origin === base.origin ? r.continue() : r.abort(),
  )
  await page.goto(new URL('/app', base).href)
  await page
    .locator('.prose')
    .waitFor({ timeout: 4500 })
    .catch(async () => {
      await page.reload()
      await page.locator('.prose').waitFor({ timeout: 7000 })
    })
  const stats = await page.evaluate(async (list) => {
    const { unpack, sourceRecommended } = await import('/src/editor/extensions.ts')
    const { sourceWriter } = await import('/src/editor/preserve.ts')
    const ed = document.querySelector('.prose').editor
    const stats = {
      mapped: 0,
      noMapping: [],
      checked: 0,
      fallback: 0,
      identical: 0,
      stable: 0,
      code: 0,
      codePreserved: 0,
      images: 0,
      imagesPreserved: 0,
      links: 0,
      linksPreserved: 0,
      web: 0,
      webPreserved: 0,
      tags: 0,
      tagsPreserved: 0,
      headings: 0,
      headingsPreserved: 0,
      table: 0,
      tablePreserved: 0,
      failures: 0,
    }
    const features = {
      code: /^(\x60{3}[^\n]*\n[\s\S]*?)^\x60{3}/gm,
      images: /!\[\[[^\]]+\]\]/g,
      links: /(?<!!)\[\[[^\]]+\]\]/g,
      web: /\]\((https?:\/\/[^)]+)\)/g,
      tags: /(?:^| )#([\p{L}\d][\p{L}\d/_-]+)/gu,
      headings: /^#{1,6}\s+(.+)$/gm,
      table: /^\|[^\n]+$/gm,
    }
    for (const raw of list) {
      try {
        const u = unpack(raw),
          src = u.content
        stats.checked++
        if (sourceRecommended(raw)) stats.fallback++
        ed.commands.setContent(src, { contentType: 'markdown', emitUpdate: false })
        const write = sourceWriter(ed, raw)
        const md = ed.getMarkdown()
        const lex = (s) => ed.markdown.instance.lexer(s)
        const symbols = (s) =>
          lex(s)
            .filter((t) => t.type !== 'space')
            .map((t) => t.type)
        if (
          JSON.stringify(symbols(src)) === JSON.stringify(symbols(md)) &&
          lex(src)
            .map((t) => t.raw)
            .join('') === src
        )
          stats.mapped++
        else
          stats.noMapping.push([
            symbols(src).join(',').slice(0, 125),
            symbols(md).join(',').slice(0, 125),
            lex(src)
              .map((t) => t.raw)
              .join('').length - src.length,
          ])
        if (write(md) === raw && write('An unrelated paragraph.\n\n' + md).endsWith(raw))
          stats.identical++
        const plain = ed.getText()
        ed.commands.setContent(md, { contentType: 'markdown', emitUpdate: false })
        if (ed.getText() === plain) stats.stable++
        for (const [kind, re] of Object.entries(features)) {
          const vals = (str) =>
            [...str.matchAll(re)].map((m) => (m[1] ?? m[0]).replace(/\s+/g, ' ').trim())
          const remaining = vals(write('An unrelated paragraph.\n\n' + md).replaceAll('\r\n', '\n'))
          for (const v of vals(src)) {
            stats[kind]++
            const i = remaining.indexOf(v)
            if (i !== -1) {
              stats[kind + 'Preserved']++
              remaining.splice(i, 1)
            }
          }
        }
      } catch {
        stats.failures++
      }
    }
    return stats
  }, notes)
  console.log(JSON.stringify(stats))
  if (stats.failures || stats.stable !== stats.checked) process.exitCode = 1
} finally {
  await browser.close()
  await host.close()
}
