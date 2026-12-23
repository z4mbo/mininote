import { dailyPreferences } from './days'
import { cardId, parseDeck, progressId, type Progress, type RecordBook } from '../study/decks'
import { archiveLimit, mediaLimit, metaPath, runZip, type Files } from './archive'
import { assetKey, imageMime, linkedImages, picture, pictureLimit } from './assets'
import { checksum, isCover, localCover } from './covers'
import { storage } from './db'
import { makeNote, type Note, type Vault } from './model'
import {
  assertText,
  cleanTitle,
  keyForPath,
  MAX_FILES,
  MAX_NOTE_BYTES,
  MAX_VAULT_BYTES,
  validatePath,
} from './paths'
import type { Notebook } from './store'

const decode = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })
const encode = new TextEncoder()
const coverFile = (id: string) => '.mininote/covers/' + id.slice(4) + '.webp'
const metaLimit = 8 * 1024 * 1024
interface Details {
  path: string
  favorite?: boolean
  modified: number
  cover?: string
  coverY?: number
  progress?: (Progress | null)[]
  fingerprint?: string
}
interface Metadata {
  format: 1
  folders: string[]
  defaultFolder?: string
  daily?: Vault['daily']
  selected?: string
  notes: Details[]
}
const integer = (n: unknown, max = 8640000000000000): n is number =>
  typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 && n <= max
function schedule(entry?: Progress | null): Progress | null {
  if (
    !entry ||
    !integer(entry.due) ||
    !integer(entry.last) ||
    !integer(entry.interval, 365) ||
    !integer(entry.reps)
  )
    return null
  return { due: entry.due, last: entry.last, interval: entry.interval, reps: entry.reps }
}
function validImage(path: string, bytes: Uint8Array) {
  const prefix = String.fromCharCode(...bytes.subarray(0, 32))
  switch (imageMime(path)) {
    case 'image/png':
      return prefix.startsWith('\x89PNG\r\n\x1a\n')
    case 'image/jpeg':
      return prefix.startsWith('\xff\xd8\xff')
    case 'image/gif':
      return /^GIF8[79]a/.test(prefix)
    case 'image/webp':
      return prefix.startsWith('RIFF') && prefix.slice(8, 12) === 'WEBP'
    case 'image/avif':
      return prefix.slice(4, 8) === 'ftyp' && /avi[fs]/.test(prefix)
    default:
      return false
  }
}

// Only ordinary files and the explicitly portable attributes below belong
// in a backup. A vault can contain capabilities and server references.
// `missed` hears that the record of earlier study progress can't be read.
// Without it there is no backup, as nobody would learn what it lacks.
export async function makeArchive(book: Notebook, missed?: () => void) {
  const { vault, notes } = book.state()
  const active = notes.filter((n) => !n.trashed)
  if (!active.length) throw Error('This vault has no notes to export.')
  const attached = book.attachments()
  const progress = await storage.get<RecordBook>('study:' + vault.id).catch((e) => {
    if (!missed) throw e
    missed()
  })
  const files: Files = Object.create(null)
  const names = new Set<string>()
  const details: Details[] = []
  let size = 0,
    media = 0
  function claim(path: string, image = false) {
    validatePath(path, image)
    const key = keyForPath(path)
    if (names.has(key)) throw Error('Two files have the same name: ' + path)
    names.add(key)
  }
  async function addImage(path: string, blob?: Blob, id?: string) {
    if (!blob)
      throw Error('Could not read the file ' + path + '. Reconnect your vault and try again.')
    media += blob.size
    if (media > mediaLimit || blob.size > (id ? MAX_NOTE_BYTES : pictureLimit))
      throw Error('A backup supports up to 64 MB of images. Save large attachments separately.')
    const bytes = await blob.arrayBuffer()
    const content = new Uint8Array(bytes)
    if (!validImage(path, content) || (id && 'pic-' + (await checksum(bytes)) !== id))
      throw Error('Check this image before backing up: ' + path)
    files[path] = content
  }
  for (const n of active) {
    claim(n.path)
    const bytes = encode.encode(n.text)
    size += bytes.length
    if (active.length > MAX_FILES || size > MAX_VAULT_BYTES || bytes.length > MAX_NOTE_BYTES)
      throw Error('Split this vault into smaller backups, up to 4,000 files and 64 MB of text.')
    files[n.path] = bytes
    const row: Details = {
      path: n.path,
      modified: n.modified,
      favorite: n.favorite || undefined,
      cover: n.cover,
      coverY: n.coverY,
    }
    const deck = (progress || n.reviews) && parseDeck(n.text)
    if (deck) {
      const scores = deck.cards.map((card) =>
        schedule(n.reviews?.[cardId(card)] ?? progress?.[progressId(n.id, card)]),
      )
      if (scores.some(Boolean)) {
        row.progress = scores
        row.fingerprint = await checksum(bytes.buffer)
      }
    }
    details.push(row)
    if (n.cover && localCover(n.cover) && !files[coverFile(n.cover)])
      await addImage(coverFile(n.cover), await storage.image(n.cover), n.cover)
  }
  for (const asset of attached) {
    claim(asset.path, true)
    await addImage(asset.path, await asset.read())
  }
  const metadata: Metadata = {
    format: 1,
    folders: vault.folders,
    defaultFolder: vault.defaultFolder,
    daily: vault.daily,
    selected: active.find((n) => n.id === vault.selected)?.path,
    notes: details,
  }
  files[metaPath] = encode.encode(JSON.stringify(metadata))
  if (files[metaPath].length > metaLimit)
    throw Error('There is too much review history for this backup.')
  const zip = await runZip(files)
  if (zip.length > archiveLimit)
    throw Error('The ZIP is too large to restore. Split the vault first.')
  return zip
}
function metadata(bytes?: Uint8Array): Metadata {
  if (!bytes) return { format: 1, notes: [], folders: [] }
  const parsed = JSON.parse(decode.decode(bytes))
  if (
    !parsed ||
    parsed.format !== 1 ||
    !Array.isArray(parsed.notes) ||
    !Array.isArray(parsed.folders) ||
    parsed.notes.length > MAX_FILES ||
    parsed.folders.length > 30000
  )
    throw Error('This version of the backup format isn’t supported.')
  return parsed
}

export async function restoreArchive(file: File) {
  if (file.size > archiveLimit) throw Error('Choose a smaller ZIP file.')
  const files = await runZip(new Uint8Array(await file.arrayBuffer()))
  const meta = metadata(files[metaPath])
  const folders = [...new Set(meta.folders.map((folder) => validatePath(folder, true)))]
  const vault: Vault = {
    id: crypto.randomUUID(),
    kind: 'browser',
    name: cleanTitle(file.name.replace(/\.zip$/i, '')) + ' · restored',
    folders,
  }
  if (meta.daily !== undefined) vault.daily = dailyPreferences(meta.daily)
  if (meta.defaultFolder) vault.defaultFolder = validatePath(meta.defaultFolder, true)
  const details = new Map(meta.notes.map((row) => [validatePath(row.path), row]))
  const notes: Note[] = []
  const extras = new Map<string, unknown>()
  for (const [path, bytes] of Object.entries(files)) {
    if (!/\.(md|tex)$/i.test(path)) continue
    const text = decode.decode(bytes)
    assertText(text)
    const n = makeNote(path, text)
    if (path === meta.selected) vault.selected = n.id
    notes.push(n)
    const row = details.get(path)
    if (!row) continue
    if (integer(row.modified)) n.modified = row.modified
    if (row.favorite === true) n.favorite = true
    if (isCover(row.cover)) {
      const id = row.cover
      if (localCover(id) && !extras.has(id)) {
        const art = coverFile(id)
        const data = files[art]
        if (
          !data ||
          !validImage(art, data) ||
          'pic-' + (await checksum(new Uint8Array(data).buffer)) !== id
        )
          throw Error('A custom cover is missing or damaged: ' + path)
        extras.set(id, new Uint8Array(data).buffer)
      }
      n.cover = id
      if (integer(row.coverY, 100)) n.coverY = row.coverY
    }
    if (
      Array.isArray(row.progress) &&
      row.fingerprint === (await checksum(new Uint8Array(bytes).buffer))
    ) {
      const deck = parseDeck(text)
      deck?.cards.forEach((card, i) => {
        const score = schedule(row.progress?.[i])
        if (score) (n.reviews ??= {})[cardId(card)] = score
      })
    }
  }
  vault.selected ??= notes[0].id
  const images = Object.keys(files).filter((name) => !name.startsWith('.') && picture.test(name))
  vault.assets = linkedImages(images, notes)
  for (const path of vault.assets) {
    if (!validImage(path, files[path])) throw Error('This file is not a supported image: ' + path)
    extras.set(assetKey(vault.id, path), new Uint8Array(files[path]).buffer)
  }
  return { vault, notes, extras }
}
