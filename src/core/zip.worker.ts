import { pack, unpack } from './zip'
import type { Files } from './archive'

self.onmessage = (event: MessageEvent<Files | Uint8Array>) => {
  try {
    const result = event.data instanceof Uint8Array ? unpack(event.data) : pack(event.data)
    postMessage(
      { result },
      {
        transfer:
          result instanceof Uint8Array
            ? [result.buffer]
            : Object.values(result).map((x) => x.buffer),
      },
    )
  } catch (error) {
    postMessage({ error: error instanceof Error ? error.message : 'Unable to read this ZIP.' })
  }
}
