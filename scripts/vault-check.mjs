/** Read-only compatibility audit. Only aggregate counts go to stdout. */
import { chromium } from '@playwright/test'
import { readFile, readdir, lstat } from 'node:fs/promises'
import { join, resolve, relative, sep } from 'node:path'
import { createServer } from 'vite'
const root = process.argv[2] && resolve(process.argv[2])
if (!root) throw new Error('Provide a folder containing Markdown files.')
const assetRoot = process.argv[3] && resolve(process.argv[3])
const notes = []
const images = []
const local = (path) =>
  relative(assetRoot ?? root, path)
    .split(sep)
    .join('/')
async function walk(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || entry.isSymbolicLink() || entry.name === 'node_modules')
      continue
    const path = join(dir, entry.name)
    if (entry.isDirectory()) await walk(path)
    else if (entry.isFile() && /\.md$/i.test(entry.name) && (await lstat(path)).size <= 2097152)
      notes.push({ path: local(path), text: await readFile(path, 'utf8') })
  }
}
await walk(root)
if (assetRoot) {
  const wanted = new Set(
    notes.flatMap((note) =>
      Array.from(note.text.matchAll(/!\[\[([^\]|\n]+)(?:\|[^\]]*)?\]\]/g), (m) =>
        m[1].split('/').at(-1).toLowerCase(),
      ),
    ),
  )
  async function pictures(dir) {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      if (entry.name.startsWith('.') || entry.isSymbolicLink() || entry.name === 'node_modules')
        continue
      const path = join(dir, entry.name)
      if (entry.isDirectory()) await pictures(path)
      else if (
        entry.isFile() &&
        wanted.has(entry.name.toLowerCase()) &&
        /\.(?:png|webp|jpe?g|gif|avif)$/i.test(entry.name) &&
        (await lstat(path)).size <= 12582912 &&
        images.length < 60
      ) {
        images.push([local(path), (await readFile(path)).toString('base64')])
      }
    }
  }
  await pictures(assetRoot)
}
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
  const stats = await page.evaluate(
    async ({ notes: list, images }) => {
      const { imagePath, imageMime, linkedImages } = await import('/src/core/assets.ts')
      const { editorExtensions } = await import('/src/editor/extensions.ts')
      const media = new Map(images)
      const paths = [...media.keys()]
      const refs = linkedImages(paths, list)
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
        imagesMatched: refs.length,
        imagesPainted: 0,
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
        schemaErrors: [],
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
      for (const { text: raw, path } of list) {
        try {
          const u = unpack(raw),
            src = u.content
          stats.checked++
          if (sourceRecommended(raw)) stats.fallback++
          ed.commands.setContent(src, { contentType: 'markdown', emitUpdate: false })
          try {
            ed.state.doc.check()
          } catch (e) {
            const formats = new Set()
            ed.state.doc.descendants((node, parent, block) => {
              if (node.isText) {
                try {
                  node.check()
                } catch {
                  formats.add(block.type.name + ':' + node.marks.map((m) => m.type.name).join(','))
                }
              }
            })
            stats.schemaErrors.push([...formats])
            stats.schemaErrors.push(
              String(e.message).match(
                /^(?:Invalid content for node|Invalid collection of marks for node|Invalid mark set for node|Unsupported attribute) [a-zA-Z]*/,
              )?.[0] ?? String(e.name),
            )
          }
          if (images.length && raw.includes('![[')) {
            const element = document.createElement('div')
            element.style.cssText = 'position:fixed;inset:0;overflow:auto;z-index:-1'
            document.body.appendChild(element)
            const rendered = new ed.constructor({
              element,
              content: src,
              contentType: 'markdown',
              extensions: editorExtensions(undefined, {
                read: async (name) => {
                  const resolved = imagePath(paths, name, path)
                  if (!resolved) return
                  return new Blob(
                    [Uint8Array.from(atob(media.get(resolved)), (c) => c.charCodeAt(0))],
                    { type: imageMime(resolved) },
                  )
                },
              }),
            })
            try {
              for (const image of element.querySelectorAll('.embedded-picture')) {
                image.scrollIntoView({ block: 'center', behavior: 'instant' })
                for (let i = 0; i < 60 && !image.querySelector('img'); i++)
                  await new Promise((r) => setTimeout(r, 15))
                const img = image.querySelector('img')
                if (img && img.naturalWidth > 0) stats.imagesPainted++
              }
            } finally {
              rendered.destroy()
              element.remove()
            }
          }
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
            const remaining = vals(
              write('An unrelated paragraph.\n\n' + md).replaceAll('\r\n', '\n'),
            )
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
    },
    { notes, images },
  )
  console.log(JSON.stringify(stats))
  if (
    stats.failures ||
    stats.schemaErrors.length ||
    stats.stable !== stats.checked ||
    stats.imagesPainted < stats.imagesMatched
  )
    process.exitCode = 1
} finally {
  await browser.close()
  await host.close()
}
