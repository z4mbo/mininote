import { zipSync, unzipSync, type UnzipFileInfo } from 'fflate'
import { MAX_FILES, MAX_NOTE_BYTES, MAX_VAULT_BYTES, keyForPath, validatePath } from './paths'
import { picture, pictureLimit } from './assets'

import { metaPath, archiveLimit, mediaLimit, type Files } from './archive'
const art = /^\.mininote\/covers\/[a-f0-9]{64}\.webp$/
export function pack(files: Files) {
  // Encoded images are already compressed.
  return zipSync(
    Object.fromEntries(
      Object.entries(files).map(([name, value]) => [
        name,
        picture.test(name) ? [value, { level: 0 as const }] : value,
      ]),
    ),
    { level: 6 },
  )
}
// fflate checks compressed structure but does not check the CRC of the
// uncompressed data. Walk the same central directory as its filter so a
// bit flip in a stored image or a valid deflate stream never goes unnoticed.
const table = Uint32Array.from({ length: 256 }, (_, byte) => {
  let crc = byte
  for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0)
  return crc
})
function crc32(bytes: Uint8Array) {
  let crc = 0xffffffff
  for (const byte of bytes) crc = (crc >>> 8) ^ table[(crc ^ byte) & 255]
  return (crc ^ 0xffffffff) >>> 0
}
function directory(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const u32 = (p: number) => view.getUint32(p, true)
  const u16 = (p: number) => view.getUint16(p, true)
  let end = bytes.length - 22
  while (end >= 0 && bytes.length - end <= 65557 && u32(end) !== 0x06054b50) end--
  if (end < 0 || bytes.length - end > 65557 || end + 22 + u16(end + 20) !== bytes.length)
    throw Error('This ZIP is damaged or incomplete.')
  if (
    u32(end + 4) !== 0 ||
    u16(end + 8) !== u16(end + 10) ||
    (end >= 20 && u32(end - 20) === 0x07064b50)
  )
    throw Error('Choose a single, standard ZIP file without ZIP64 or split volumes.')
  let cursor = u32(end + 16)
  if (cursor + u32(end + 12) !== end) throw Error('The ZIP directory is incomplete.')
  return () => {
    if (cursor + 46 > end || u32(cursor) !== 0x02014b50)
      throw Error('The ZIP directory is damaged.')
    if (u16(cursor + 8) & 1) throw Error('Decrypt the ZIP on your device before importing it.')
    const crc = u32(cursor + 16)
    cursor += 46 + u16(cursor + 28) + u16(cursor + 30) + u16(cursor + 32)
    return crc
  }
}
export function unpack(bytes: Uint8Array): Files {
  if (!bytes.length || bytes.byteLength > archiveLimit) throw Error('Choose a smaller ZIP file.')
  const names = new Set<string>()
  const next = directory(bytes)
  const checks = new Map<string, { crc: number; size: number }>()
  let notes = 0,
    size = 0,
    media = 0,
    entries = 0
  function accept(file: UnzipFileInfo) {
    if (++entries > 30000) throw Error('This archive has too many entries.')
    const { name, originalSize } = file
    const crc = next()
    if (file.compression === 0 && file.size !== originalSize)
      throw Error('The ZIP contains a damaged file.')
    if (
      !Number.isSafeInteger(originalSize) ||
      originalSize < 0 ||
      name.includes('\\') ||
      name.startsWith('/') ||
      name.split('/').some((s) => s === '..' || s === '.') ||
      name.includes('\0')
    )
      throw Error('This ZIP contains an unsafe path.')
    if (name.endsWith('/')) return false
    if (name === metaPath) {
      if (originalSize > 8 * 1024 * 1024) throw Error('Backup metadata is too large.')
    } else if (art.test(name)) {
      media += originalSize
      if (originalSize > MAX_NOTE_BYTES) throw Error('A cover is larger than 2 MB.')
    } else {
      if (
        name
          .split('/')
          .some((s) => s.startsWith('.') || s === '__MACOSX' || s.toLowerCase() === 'node_modules')
      )
        return false
      if (/\.(md|tex)$/i.test(name)) {
        validatePath(name)
        size += originalSize
        if (originalSize > MAX_NOTE_BYTES || ++notes > MAX_FILES || size > MAX_VAULT_BYTES)
          throw Error('A vault can hold up to 4,000 notes, 2 MB each and 64 MB of text in total.')
      } else if (picture.test(name)) {
        validatePath(name, true)
        media += originalSize
        if (originalSize > pictureLimit) throw Error('An image is larger than 12 MB.')
      } else return false
    }
    if (media > mediaLimit) throw Error('The ZIP contains more than 64 MB of images.')
    const key = keyForPath(name)
    if (names.has(key)) throw Error('Two files in the ZIP have the same name.')
    names.add(key)
    checks.set(name, { crc, size: originalSize })
    return true
  }
  const files = unzipSync(bytes, { filter: accept })
  if (!notes) throw Error('This ZIP contains no Markdown or LaTeX notes.')
  if (Object.keys(files).length !== names.size) throw Error('Could not read the entire backup.')
  for (const [name, { crc, size }] of checks) {
    const data = files[name]
    if (data?.byteLength !== size || crc32(data) !== crc)
      throw Error('This file failed the ZIP integrity check: ' + name)
  }
  return files
}
