import type { Dot } from './layout'

interface Projection {
  width: number
  height: number
  centerX: number
  centerY: number
  zoom: number
  current?: string
  selected?: string
  adjacent: Set<string>
  dense: boolean
}
interface Rect {
  x: number
  y: number
  w: number
  h: number
}
type Caption = { left: number; top: number; max: number }
let pencil: CanvasRenderingContext2D | null
const cache = new Map<string, number>()
function measure(text: string, origin: boolean, small: boolean, tag: boolean) {
  // As in graph.css.
  const font = tag
    ? '450 13px "Inter Variable",sans-serif'
    : (origin ? (small ? '500 19px' : '500 25px') : '450 15px') + ' "Newsreader Variable",serif'
  const key = font + ' ' + text
  let painted = cache.get(key)
  if (painted !== undefined) return painted
  if (typeof document !== 'undefined' && pencil === undefined) {
    pencil = document.createElement('canvas').getContext('2d')
    void document.fonts.ready.then(() => cache.clear())
  }
  if (pencil) pencil.font = font
  painted = pencil ? pencil.measureText(text).width : text.length * (origin ? 10 : 7)
  if (cache.size > 2400) cache.clear()
  cache.set(key, painted)
  return painted
}

export function radius(node: Dot, zoom: number) {
  return node.radius * Math.max(0.63, Math.min(1.45, Math.sqrt(zoom)))
}

// Labels stay at reading size when zooming. Test the actual screen-space
// boxes against both neighboring seeds and already placed, higher-priority
// labels. A name that can't fit still appears on focus and in search.
export function captions(nodes: Dot[], p: Projection) {
  const small = p.width <= 760
  const placed = new Map<string, Caption>()
  if (!p.width || !p.height) return placed
  const priority = (n: Dot) =>
    n.id === p.selected ? 10000 : n.id === p.current ? 5000 : p.adjacent.has(n.id) ? 1000 : n.degree
  const centers = nodes
    .map((n) => ({
      n,
      x: p.centerX + n.x * p.zoom,
      y: p.centerY + n.y * p.zoom,
      r: radius(n, p.zoom),
      rank: priority(n),
    }))
    .sort((a, b) => b.rank - a.rank)
  const boxes: Rect[] = []
  for (const { n, x, y, r, rank } of centers) {
    if (p.dense && p.zoom < 1.6 && rank < 4) continue
    if (x < -35 || y < -35 || x > p.width + 35 || y > p.height + 35) continue
    const origin = n.id === p.current
    const h = origin ? (small ? 12 : 15) : 10
    const max = Math.min(p.width - 16, origin ? 260 : small ? 176 : 204)
    const w = Math.min(
      max / 2,
      Math.ceil(measure(n.name, origin, small, n.tag) * 0.5) + (origin ? 5 : 6),
    )
    const offset = r + h + (origin ? 12 : small ? 5 : 7)
    const left = Math.max(w + 4, Math.min(p.width - w - 4, x))
    const where = [
      [left, y + offset],
      [left, y - offset],
      [x + w + r + 8, y],
      [x - w - r - 8, y],
      // Failing those, above or below with one end level with the seed.
      ...[offset, -offset].flatMap((v) => [
        [x + w - r, y + v],
        [x - w + r, y + v],
      ]),
    ]
    let best = Infinity,
      chosen: Rect | undefined
    for (const [u, v] of where) {
      if (u - w < 2 || u + w > p.width - 2 || v - h < 0 || v + h > p.height) continue
      let loss = 0
      for (const box of boxes) {
        if (Math.abs(box.x - u) < box.w + w + 3 && Math.abs(box.y - v) < box.h + h + 2) {
          loss += 4
          break
        }
      }
      if (loss >= best) continue
      for (const other of centers) {
        if (other.n === n) continue
        const dx = Math.max(0, Math.abs(other.x - u) - w),
          dy = Math.max(0, Math.abs(other.y - v) - h)
        const margin = other.r + (other.n.id === p.current || other.n.id === p.selected ? 7 : 4)
        if (dx * dx + dy * dy < margin * margin) loss += 2
        if (loss >= best) break
      }
      if (loss < best) {
        best = loss
        chosen = { x: u, y: v, w, h }
      }
      if (!best) break
    }
    if (!chosen || (best && rank < 5000)) continue
    placed.set(n.id, { left: chosen.x - x, top: chosen.y - y, max })
    boxes.push(chosen)
  }
  return placed
}
