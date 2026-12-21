export async function checksum(bytes: ArrayBuffer) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)))
    .map((v) => v.toString(16).padStart(2, '0'))
    .join('')
}
export function checkWebp(data: ArrayBuffer) {
  if (data.byteLength < 20 || data.byteLength > 2097152) throw Error('Invalid WebP file size.')
  const mark = new DataView(data)
  if (
    mark.getUint32(0) !== 0x52494646 ||
    mark.getUint32(4, true) !== data.byteLength - 8 ||
    mark.getUint32(8) !== 0x57454250 ||
    ![0x56503820, 0x5650384c, 0x56503858].includes(mark.getUint32(12))
  )
    throw Error('This image is not a valid WebP.')
}
