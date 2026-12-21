import { buildWorker } from './offline.mjs'
import { siteImages } from '../src/landing/paintings.ts'
import sharp from 'sharp'
import { mkdir, readFile, writeFile, unlink } from 'node:fs/promises'
import path from 'node:path'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { runnerImport } from 'vite'

const origin = 'https://mininote.imbored.fun'
const dist = path.resolve('dist')
const read = (file) => readFile(path.join(dist, file), 'utf8')
const write = (file, value) => writeFile(path.join(dist, file), value, 'utf8')
const template = await read('index.html')
const manifest = JSON.parse(await read('.vite/manifest.json'))
const escape = (text) =>
  text
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
const head = (source, content) => source.replace('</head>', () => content + '\n  </head>')
const withoutMetadata = template
  .replace(/<meta\s+name="description"[^>]*>/gi, '')
  .replace(/<title>[^<]+<\/title>/, '')
const editor = head(
  withoutMetadata,
  '<title>Mininote</title>\n    <meta name="robots" content="noindex, nofollow, noarchive" />',
)
await write('editor.html', editor)
if (process.env.TAURI_ENV_PLATFORM) {
  await write('index.html', editor)
} else {
  const {
    module: { default: Site, pages, starters },
  } = await runnerImport('./src/landing/Site.tsx', { configFile: false })
  const client = manifest['src/landing/publicSite.ts']
  if (!client?.css?.length) throw Error('Missing styles for the public site')
  const styles = client.css
    .map((file) => '<link rel="stylesheet" href="/' + file + '" />')
    .join('\n')
  await mkdir(path.join(dist, 'site'), { recursive: true })
  for (const { path: target, from, width } of siteImages) {
    await sharp(path.join(dist, from))
      .resize({ width, withoutEnlargement: true })
      .webp({ quality: 82 })
      .toFile(path.join(dist, target))
  }
  await mkdir(path.join(dist, 'uses'), { recursive: true })
  await mkdir(path.join(dist, 'templates'), { recursive: true })
  for (const item of starters) await write('templates/' + item.slug + '.md', item.text)
  const schema = {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'WebSite', url: origin + '/', name: 'Mininote', inLanguage: 'en' },
      {
        '@type': 'SoftwareApplication',
        name: 'Mininote',
        url: origin + '/',
        image: origin + '/social.png',
        description: pages[0].description,
        applicationCategory: 'ProductivityApplication',
        operatingSystem: 'Web, Windows, macOS, Linux',
        offers: { '@type': 'Offer', price: 0, priceCurrency: 'EUR' },
        license: 'https://opensource.org/license/mit',
        sameAs: 'https://github.com/z4mbo/mininote',
      },
    ],
  }
  for (const page of pages) {
    const home = page.path === '/'
    const canonical = origin + page.path
    const social =
      origin + (home ? '/social.png' : '/social/' + page.path.split('/').pop() + '.jpg')
    const metadata = home
      ? schema
      : {
          '@context': 'https://schema.org',
          '@type': 'Article',
          headline: page.title.split(' · ')[0],
          description: page.description,
          url: canonical,
          inLanguage: 'en',
          author: { '@type': 'Organization', name: 'Mininote', url: origin + '/' },
          image: social,
        }
    const markup = renderToString(createElement(Site, { path: page.path }))
    const tags = [
      '<title>' + escape(page.title) + '</title>',
      '<meta name="description" content="' + escape(page.description) + '" />',
      '<link rel="canonical" href="' + canonical + '" />',
      '<meta property="og:url" content="' + canonical + '" />',
      '<meta property="og:title" content="' + escape(page.title) + '" />',
      '<meta property="og:description" content="' + escape(page.description) + '" />',
      '<link rel="modulepreload" href="/' + client.file + '" />',
      styles,
      '<script type="application/ld+json">' +
        JSON.stringify(metadata).replaceAll('<', '\\u003c') +
        '</script>',
    ].join('\n    ')
    const url = home ? '/' : page.path + '/'
    const output = head(withoutMetadata, tags)
      .replace(
        '<div id="root"></div>',
        () => '<div id="root" data-page="' + url + '">' + markup + '</div>',
      )
      .replace('https://mininote.imbored.fun/social.png', social)
      .replace(
        'Mininote over a Japanese ink painting of a lake at sunrise.',
        home ? 'Mininote over a Japanese ink painting of a lake at sunrise.' : escape(page.title),
      )
      .replace(
        'property="og:type" content="website"',
        'property="og:type" content="' + (home ? 'website' : 'article') + '"',
      )
    if (!output.includes('<h1>')) throw Error('Missing static HTML ' + page.path)
    if (output.match(/<meta\s+name="description"/gi)?.length !== 1)
      throw Error('Expected exactly one page description on ' + page.path)
    await write(home ? 'index.html' : page.path.slice(1) + '.html', output)
  }
  await write(
    'robots.txt',
    'User-agent: *\nDisallow: /api/\n\nSitemap: ' + origin + '/sitemap.xml\n',
  )
  await write(
    'sitemap.xml',
    '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
      pages.map((page) => '  <url><loc>' + origin + page.path + '</loc></url>').join('\n') +
      '\n</urlset>\n',
  )
  await buildWorker(dist)
  console.log('Built ' + pages.length + ' public pages and an isolated noindex app shell.')
}
await unlink(path.join(dist, '.vite/manifest.json'))
