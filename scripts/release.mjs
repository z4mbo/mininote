import { readFile, readdir, copyFile, mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'

// Run from the project root after downloading the workflow artifacts to
// artifacts/desktop-X.Y.Z. Publish the release, then re-run with --verify to
// check the remote sizes and digests before updating the website.
const { version } = JSON.parse(await readFile('package.json', 'utf8'))
if (!/^\d+\.\d+\.\d+$/.test(version)) throw Error('Expected a stable version number')
const input = path.resolve('artifacts/desktop-' + version)
const output = path.resolve('artifacts/release-' + version)
const files = await readdir(input, { recursive: true })
const platforms = [
  ['macOS', 'Apple silicon & Intel', 'universal.dmg', 'macos-universal.dmg', null],
  ['Windows', 'x64 · Installer', 'x64-setup.exe', 'windows-x64.exe', 'MZ'],
  ['Linux', 'x64 · AppImage', 'amd64.AppImage', 'linux-x86_64.AppImage', '\x7fELF'],
  ['Linux', 'x64 · Debian & Ubuntu', 'amd64.deb', 'linux-amd64.deb', '!<arch>'],
]
await mkdir(output, { recursive: true })
const builds = []
for (const [os, detail, source, suffix, magic] of platforms) {
  const found = files.filter((item) => path.basename(item) === 'Mininote_' + version + '_' + source)
  if (found.length !== 1) throw Error('Missing or ambiguous ' + source)
  const src = path.join(input, found[0])
  const content = await readFile(src)
  if (
    content.length < 1000000 ||
    (magic
      ? !content.subarray(0, magic.length).equals(Buffer.from(magic))
      : content.subarray(-512, -508).toString() !== 'koly')
  )
    throw Error('Unexpected package type ' + source)
  const file = 'Mininote-' + version + '-' + suffix
  const sha256 = createHash('sha256').update(content).digest('hex')
  builds.push({ name: os, detail, file, sha256, size: content.length, os })
  await copyFile(src, path.join(output, file))
}
const checksums = builds.map((b) => b.sha256 + '  ' + b.file + '\n').join('')
await writeFile(path.join(output, 'SHA256SUMS.txt'), checksums)
console.log(checksums)
if (process.argv.includes('--verify')) {
  const { assets, isDraft } = JSON.parse(
    execFileSync(
      'gh',
      ['release', 'view', 'v' + version, '--repo', 'z4mbo/mininote', '--json', 'assets,isDraft'],
      { encoding: 'utf8' },
    ),
  )
  if (isDraft) throw Error('Release is a draft')
  for (const build of [
    ...builds,
    {
      file: 'SHA256SUMS.txt',
      size: Buffer.byteLength(checksums),
      sha256: createHash('sha256').update(checksums).digest('hex'),
    },
  ]) {
    const asset = assets.find((a) => a.name === build.file)
    if (
      asset?.size !== build.size ||
      asset?.digest !== 'sha256:' + build.sha256 ||
      asset?.state !== 'uploaded'
    )
      throw Error('Verify ' + build.file + ' before publishing downloads')
  }
  await writeFile(
    'public/downloads/release.json',
    JSON.stringify({ version, builds }, null, 2) + '\n',
  )
  console.log('Verified ' + version + ' and refreshed the download manifest')
}
