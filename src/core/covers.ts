import { checksum } from './bytes'
import { fileIsImage, imageMime } from './assets'
import { storage } from './db'
import { collection } from './catalog'
export * from './catalog'
import { desktop } from './disk'
export function localCover(id: string) {
  return /^pic-[0-9a-f]{64}$/.test(id)
}
export function isCover(value: unknown): value is string {
  return typeof value === 'string' && (localCover(value) || collection.some((a) => a.id === value))
}
export { checksum } from './bytes'
export async function saveCover(blob: Blob) {
  if (blob.size > 2097152) throw new Error('Try a smaller picture.')
  const bytes = await blob.arrayBuffer()
  const id = 'pic-' + (await checksum(bytes))
  await storage.set(id, bytes)
  return id
}
export async function uploadCover(file: File) {
  return saveCover(await encodeImage(file))
}
export async function encodeImage(file: File) {
  if (!fileIsImage(file) || file.size > 25 * 1024 * 1024)
    throw new Error('Choose a JPG, WebP, PNG, GIF or AVIF up to 25 MB.')
  const source = file.type.startsWith('image/')
    ? file
    : file.slice(0, file.size, imageMime(file.name))
  const bitmap = await createImageBitmap(source).catch(() => {
    throw new Error('This picture could not be read. Try choosing it again.')
  })
  try {
    if (bitmap.width * bitmap.height > 64000000)
      throw new Error('This image is too large to preview.')
    const canvas = document.createElement('canvas')
    const ratio = Math.min(1, 2400 / bitmap.width, 1800 / bitmap.height)
    canvas.width = Math.max(1, Math.round(bitmap.width * ratio))
    canvas.height = Math.max(1, Math.round(bitmap.height * ratio))
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    const encode = (quality: number) =>
      new Promise<Blob>((ok, no) =>
        canvas.toBlob(
          (data) => (data ? ok(data) : no(new Error('Could not read the image.'))),
          'image/webp',
          quality,
        ),
      )
    const result = await encode(0.86)
    const encoded = result.size > 2097152 ? await encode(0.68) : result
    if (encoded.type !== 'image/webp')
      throw Error('This browser cannot encode WebP. Try the desktop app or a different browser.')
    if (encoded.size > 2097152)
      throw Error('The image is too large after compression. Choose a smaller file.')
    return encoded
  } finally {
    bitmap.close()
  }
}
export const wallpapers = (desktop ? 'https://mininote.imbored.fun' : '') + '/api/wallpapers'
