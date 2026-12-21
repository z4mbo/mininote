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
export async function checksum(bytes: ArrayBuffer) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)))
    .map((v) => v.toString(16).padStart(2, '0'))
    .join('')
}
export async function saveCover(blob: Blob) {
  if (blob.size > 2097152) throw new Error('Try a smaller picture.')
  const bytes = await blob.arrayBuffer()
  const id = 'pic-' + (await checksum(bytes))
  await storage.set(id, bytes)
  return id
}
export async function uploadCover(file: File) {
  if (!/^image\/(?:png|jpeg|webp|avif|gif)$/.test(file.type) || file.size > 25 * 1024 * 1024)
    throw new Error('Choose a JPG, WebP, PNG, GIF or AVIF up to 25 MB.')
  const bitmap = await createImageBitmap(file)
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
    return saveCover(result.size > 2097152 ? await encode(0.68) : result)
  } finally {
    bitmap.close()
  }
}
export const wallpapers = (desktop ? 'https://mininote.imbored.fun' : '') + '/api/wallpapers'
