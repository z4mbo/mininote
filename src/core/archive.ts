import ZipWorker from './zip.worker?worker&inline'
import { MAX_VAULT_BYTES } from './paths'
export const metaPath = '.mininote/backup-v1.json'
export const mediaLimit = 64 * 1024 * 1024
export const archiveLimit = MAX_VAULT_BYTES + mediaLimit + 10 * 1024 * 1024
export type Files = Record<string, Uint8Array>

export function runZip(input: Files): Promise<Uint8Array>
export function runZip(input: Uint8Array): Promise<Files>
export async function runZip(input: Files | Uint8Array): Promise<Files | Uint8Array> {
  if (import.meta.env.MODE === 'test') {
    const { pack, unpack } = await import('./zip')
    return input instanceof Uint8Array ? unpack(input) : pack(input)
  }
  const worker = new ZipWorker()
  try {
    return await new Promise<Files | Uint8Array>((resolve, reject) => {
      worker.onmessage = ({ data }) =>
        data.error ? reject(Error(data.error)) : resolve(data.result)
      worker.onerror = () =>
        reject(Error('Unable to start the ZIP worker. Reload Mininote and try again.'))
      const buffers =
        input instanceof Uint8Array ? [input.buffer] : Object.values(input).map((x) => x.buffer)
      worker.postMessage(input, [...new Set(buffers)])
    })
  } finally {
    worker.terminate()
  }
}
