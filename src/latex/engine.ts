import { openDB, type DBSchema } from 'idb'
import { checksum } from '../core/bytes'
import runtime from './runtime.json'

const entries = Object.entries(runtime.files)
export const downloadSize = entries.reduce((total, [, file]) => total + file.size, 0)
const limit = 32 * 1024 * 1024
const cacheName = 'mininote-typesetting'
interface Cache extends DBSchema {
  runtime: { key: string; value: ArrayBuffer }
}
function database() {
  return openDB<Cache>(cacheName, 1, {
    upgrade(db) {
      db.createObjectStore('runtime')
    },
  })
}
const key = (path: string) => runtime.release + '/' + path
export async function installed() {
  const db = await database()
  try {
    const files = new Set(await db.getAllKeys('runtime'))
    return entries.every(([name]) => files.has(key(name)))
  } finally {
    db.close()
  }
}
export async function removeEngine() {
  const db = await database()
  try {
    await db.clear('runtime')
  } finally {
    db.close()
  }
}

async function download(name: string, size: number, signal: AbortSignal) {
  // URLs come exclusively from the pinned release list. Nothing from a
  // document, including its file name or packages, can produce a request.
  const response = await fetch(key(name), {
    credentials: 'omit',
    cache: 'no-store',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    signal,
  })
  if (!response.ok || !response.body)
    throw Error('Could not download the LaTeX engine. Check your connection and try again.')
  const reader = response.body.getReader()
  const data = new Uint8Array(size)
  let written = 0
  while (true) {
    const chunk = await reader.read()
    if (chunk.done) break
    if (chunk.value.length + written > size) {
      await reader.cancel()
      throw Error('Unexpected LaTeX download size.')
    }
    data.set(chunk.value, written)
    written += chunk.value.length
  }
  if (written !== size) throw Error('Incomplete LaTeX download. Try resuming it.')
  return data.buffer
}

export async function prepareEngine(
  install: boolean,
  signal: AbortSignal,
  progress: (done: number) => void,
) {
  const files = new Map<string, ArrayBuffer>()
  const db = await database()
  const pending = entries.slice()
  let done = 0
  async function next() {
    while (pending.length) {
      signal.throwIfAborted()
      const [name, { sha256, size }] = pending.shift()!
      let body = await db.get('runtime', key(name))
      const stored = !!body
      if (!body) {
        if (!install) throw Error('LaTeX needs to be downloaded on this device.')
        body = await download(name, size, signal)
      }
      signal.throwIfAborted()
      if (body.byteLength !== size || (await checksum(body)) !== sha256) {
        await db.delete('runtime', key(name))
        throw Error('This engine file did not match its checksum. Reinstall LaTeX and try again.')
      }
      if (!stored) await db.put('runtime', body, key(name))
      files.set(name, body)
      done += size
      progress(done)
    }
  }
  try {
    await Promise.all([next(), next(), next(), next()])
    return files
  } finally {
    db.close()
  }
}

export type Failure = { message: string; line?: number; details?: string }
export function diagnostic(log: string, reason: string): Failure {
  const file = log.match(/^(?:\.?\/)?document\.tex:(\d+):[ \t]*(.+)$/m)
  const l = file?.[1] ?? log.match(/^l\.(\d+)\b/m)?.[1]
  const problem = (file?.[2] ?? log.match(/^!\s*(.+)$/m)?.[1] ?? reason).slice(0, 480)
  const missing = problem.match(/File [^\w./-]([\w.-]+\.(?:sty|cls|tex|def))['’] not found/)
  return {
    message: missing
      ? missing[1] + ' is unavailable in this offline edition.'
      : problem || 'The document could not be typeset.',
    line: l ? Number(l) : undefined,
    details: log.trim().slice(-5000),
  }
}
export type Output =
  | { pdf: ArrayBuffer; time: number; sync: string; error?: undefined }
  | { error: Failure; pdf?: undefined }
export function validPDF(bytes: unknown): bytes is ArrayBuffer {
  if (!(bytes instanceof ArrayBuffer) || bytes.byteLength < 10 || bytes.byteLength > limit)
    return false
  return new TextDecoder().decode(bytes.slice(0, 5)) === '%PDF-'
}
export async function compile(
  source: string,
  files: Map<string, ArrayBuffer>,
  signal: AbortSignal,
): Promise<Output> {
  const started = performance.now()
  signal.throwIfAborted()
  // Siglum 0.2.2 inclusive of its BusyTeX glue, pinned by SHA-256. Give
  // the worker an in-memory copy of the bundled files, without a package
  // service. The source is always transferred as data after initialization.
  const bundles = new Map<string, ArrayBuffer>()
  const results = await Promise.all(
    entries.flatMap(([filename]) => {
      const name = filename.match(/^bundles\/([\w-]+)\.data\.gz$/)?.[1]
      if (!name) return []
      return [
        new Response(
          new Blob([files.get(filename)!]).stream().pipeThrough(new DecompressionStream('gzip')),
        )
          .arrayBuffer()
          .then((data) => [name, data] as const),
      ]
    }),
  )
  for (const [name, data] of results) bundles.set(name, data)
  const manifest = JSON.parse(new TextDecoder().decode(files.get('bundles/file-manifest.json')!))
  const wasmModule = await WebAssembly.compile(files.get('wasm/busytex.wasm')!)
  signal.throwIfAborted()
  const code = new Blob(
    [
      files.get('wasm/busytex.js')!,
      '\n;\n',
      files.get('worker.js')!,
      '\n;busytexScriptLoaded=true;self.fetch=()=>Promise.reject(Error("Offline"));self.importScripts=()=>{throw Error("Offline")};self.XMLHttpRequest=self.WebSocket=self.EventSource=undefined;\n',
    ],
    { type: 'text/javascript' },
  )
  const url = URL.createObjectURL(code)
  let worker: Worker | undefined
  let timer: number | undefined
  let onAbort: () => void = () => {}
  try {
    const w = (worker = new Worker(url))
    return await new Promise<Output>((resolve, reject) => {
      onAbort = () => reject(new DOMException('Stopped', 'AbortError'))
      signal.addEventListener('abort', onAbort, { once: true })
      timer = window.setTimeout(
        () =>
          reject(Error('Typesetting took over 30 seconds. Check for loops or try a shorter file.')),
        30000,
      )
      w.onerror = () => reject(Error('The LaTeX worker stopped unexpectedly.'))
      w.onmessageerror = () => reject(Error('The LaTeX engine is unavailable in this browser.'))
      w.onmessage = ({ data }) => {
        if (data.type === 'ready') {
          w.postMessage(
            {
              type: 'compile',
              id: 1,
              source: source.replace(/^\uFEFF/, ''),
              mainFile: 'document.tex',
              engine: 'pdflatex',
              bundleData: bundles,
              options: { enableLazyFS: true, enableCtan: false, maxRetries: 1, verbose: false },
              deferredBundleNames: [],
            },
            [...bundles.values()],
          )
        } else if (data.type === 'compile-response') {
          if (data.success && validPDF(data.pdfData))
            resolve({
              pdf: data.pdfData,
              time: performance.now() - started,
              sync: typeof data.syncTexData === 'string' ? data.syncTexData : '',
            })
          else
            resolve({
              error: diagnostic(
                String(data.log || ''),
                data.success
                  ? 'The PDF is invalid or larger than 32 MB.'
                  : String(data.error || ''),
              ),
            })
        } else if (['bundle-fetch', 'file-range-fetch', 'ctan-fetch'].includes(data.type)) {
          w.postMessage({
            type: data.type + '-response',
            requestId: data.requestId,
            success: false,
            error: 'Unavailable offline',
          })
        }
      }
      w.postMessage({
        type: 'init',
        manifest,
        wasmModule,
        packageMapData: {},
        bundleDepsData: {},
        bundleRegistryData: [...bundles.keys()],
        verbose: false,
      })
    })
  } finally {
    signal.removeEventListener('abort', onAbort)
    window.clearTimeout(timer)
    worker?.terminate()
    URL.revokeObjectURL(url)
  }
}
