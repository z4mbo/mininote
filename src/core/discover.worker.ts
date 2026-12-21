import { discover } from './discover'
import type { Note } from './model'

self.onmessage = ({ data }: MessageEvent<{ active: string; pages: Note[] }>) => {
  try {
    const source = data.pages.find((n) => n.id === data.active)
    self.postMessage({ results: source ? discover(source, data.pages) : [] })
  } catch {
    self.postMessage({ error: 'These notes could not be compared. Try a shorter note.' })
  }
}
