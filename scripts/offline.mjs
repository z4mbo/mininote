import { createHash } from 'node:crypto'
import { readFile, readdir, writeFile } from 'node:fs/promises'
import path from 'node:path'

export async function buildWorker(dist) {
  const script = await readFile(new URL('./worker.js', import.meta.url), 'utf8')
  const files = [
    'editor.html',
    'manifest.webmanifest',
    'mark.svg',
    'grain.svg',
    'hero.webp',
    'kyoto.webp',
    'site/spring-wide.webp',
    'dusk.webp',
    'icon-192.png',
    'icon-512.png',
  ]
  const extras = []
  for (const name of await readdir(path.join(dist, 'assets'))) {
    if (/^pdf[.\w-]*\.m?js$/.test(name)) {
      extras.push('/assets/' + name)
      continue
    }
    if (/^[\w.-]+\.(?:js|css|woff2)$/.test(name)) files.push('assets/' + name)
  }
  const art = []
  for (const name of await readdir(path.join(dist, 'art'))) {
    if (!/^[a-z0-9-]+\.webp$/.test(name)) continue
    // Include thumbnails and the sample notebook's covers. Original museum
    // images are cached only when used to avoid an up-front gallery download.
    if (
      name.endsWith('-small.webp') ||
      ['ejiri.webp', 'lilies.webp', 'great-wave.webp'].includes(name)
    )
      files.push('art/' + name)
    else art.push('/art/' + name)
  }
  const hash = createHash('sha256')
  hash.update(script)
  const required = {}
  for (const file of files.sort()) {
    const bytes = await readFile(path.join(dist, file))
    hash.update(file)
    hash.update(bytes)
    required['/' + file] = 'sha256-' + createHash('sha256').update(bytes).digest('base64')
  }
  hash.update(JSON.stringify(art.sort()))
  hash.update(JSON.stringify(extras.sort()))
  const id = hash.digest('hex').slice(0, 20)
  const release = { id, files: required, art, extras }
  const generated = script.replace(/\/\* MININOTE_BUILD \*\/\s*null/, () => JSON.stringify(release))
  if (generated === script) throw Error('Missing service worker manifest')
  await writeFile(path.join(dist, 'vault-worker.js'), generated)
  console.log('Prepared offline editor ' + id + ' with ' + files.length + ' static files.')
}
