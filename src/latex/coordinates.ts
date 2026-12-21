// pdfTeX writes positions in scaled points, with the origin at top left.
// Use only the document's own horizontal boxes and character positions.
// Ignore records that refer to class/style files or other inputs.
export type Point = { x: number; y: number; line: number }
export type Index = Map<number, Point[]>
export function positions(raw: string): Index {
  const result: Index = new Map()
  if (!raw || raw.length > 12_000_000) return result
  const tag = raw.match(/^Input:(\d+):(?:\.?\/)?document\.tex\r?$/m)?.[1]
  if (!tag) return result
  const unit = Number(raw.match(/^Unit:(\d+)/m)?.[1] ?? 1)
  const mag = Number(raw.match(/^Magnification:(\d+)/m)?.[1] ?? 1000)
  const factor = ((72 / 72.27 / 65536) * mag) / 1000
  const dx = Number(raw.match(/^X Offset:(-?\d+)/m)?.[1] ?? 0) * factor
  const dy = Number(raw.match(/^Y Offset:(-?\d+)/m)?.[1] ?? 0) * factor
  let page = 0,
    previous = 0
  for (const m of raw.matchAll(
    /^(?:\{(\d+)|([xgkh(\[])(\d+),(\d+)(?:,\d+)?:(-?\d+),(-?\d+|=))/gm,
  )) {
    if (m[1]) {
      page = Number(m[1])
      previous = 0
      continue
    }
    const y = m[6] === '=' ? previous : Number(m[6])
    previous = y
    if (!page || m[3] !== tag || m[2] !== 'x') continue
    const points = result.get(page) ?? []
    const line = Number(m[4])
    if (!line) continue
    points.push({ x: Number(m[5]) * unit * factor + dx, y: y * unit * factor + dy, line })
    if (points.length === 1) result.set(page, points)
  }
  return result
}
export function lineAt(points: Point[], x: number, y: number) {
  let nearest: Point | undefined
  let closest = Infinity
  for (const point of points) {
    const dx = Math.abs(x - point.x),
      dy = Math.abs(y - point.y + 3)
    if (dy > 12 || dx > 65) continue
    const score = dy * 5 + dx * 0.6
    if (score < closest) {
      nearest = point
      closest = score
    }
  }
  return nearest
}
