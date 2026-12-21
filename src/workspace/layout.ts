import {
  forceCenter,
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY,
  type SimulationNodeDatum,
  type SimulationLinkDatum,
} from 'd3-force'
import { graphData } from '../core/links'
import type { Note } from '../core/model'
import { dirname, title } from '../core/paths'

export type Dot = SimulationNodeDatum & {
  id: string
  name: string
  tag: boolean
  folder: string
  degree: number
  note?: Note
  x: number
  y: number
  radius: number
  caption: string
  w: number
}
export type Edge = SimulationLinkDatum<Dot> & { source: Dot; target: Dot; bend?: number }
export const limit = 420
type Config = {
  width: number
  height: number
  tags: boolean
  current?: string
  focus?: string
  search?: string
}
function caption(name: string, length: number) {
  if (name.length <= length) return name
  const suffix = name.match(/ · (?:Quiz|Flashcards)$/)?.[0] ?? ''
  const start = [...name]
    .slice(0, Math.max(4, length - 1 - suffix.length))
    .join('')
    .trimEnd()
  return start + '…' + suffix
}
export function layout(graph: ReturnType<typeof graphData>, config: Config) {
  const { width, height, current, focus, search, tags } = config
  const portrait = width < 570
  if (!width || !height)
    return {
      nodes: [] as Dot[],
      edges: [] as Edge[],
      total: graph.live.length,
      compact: false,
      dense: false,
    }
  const subset = graph.live.filter(
    (n) => !focus || n.id === focus || graph.neighbors.get(focus)?.has(n.id),
  )
  const items =
    subset.length > limit && search
      ? subset.filter((n) => n.path.toLowerCase().includes(search))
      : subset
  const live = items.slice(0, limit)
  if (current && items.length > limit && !live.some((n) => n.id === current)) {
    const n = items.find((n) => n.id === current)
    if (n) live[live.length - 1] = n
  }
  live.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
  const compact = live.length > 42 || (width * height) / live.length < 9500
  const crowded = portrait && compact
  const dense = live.length > 120
  const nodes = live.map<Dot>((n) => {
    const degree = graph.neighbors.get(n.id)?.size ?? 0
    const hot = current === n.id
    const hasArt = n.cover && (!compact || hot)
    const radius = hasArt
      ? hot
        ? portrait
          ? 26
          : 40
        : portrait
          ? 17
          : 24
      : hot
        ? 15
        : Math.min(14, (dense ? 3 : crowded ? 4 : 6) + Math.sqrt(degree) * 1.6)
    const name = title(n.path)
    const label = caption(name, portrait ? (crowded ? 16 : 21) : 26)
    return {
      id: n.id,
      name,
      caption: label,
      tag: false,
      folder: dirname(n.path),
      degree,
      radius,
      note: n,
      x: NaN,
      y: NaN,
      w: Math.max(
        radius + 8,
        Math.min(
          portrait ? (crowded ? 42 : 58) : 95,
          label.length * (hot ? 4.6 : portrait ? 3 : 3.6) + 6,
        ),
      ),
    }
  })
  const map = new Map(nodes.map((n) => [n.id, n]))
  const edges: Edge[] = []
  for (const e of graph.edges) {
    const source = map.get(e.source),
      target = map.get(e.target)
    if (source && target) edges.push({ source, target })
  }
  if (tags)
    for (const [tag, ids] of [...graph.tags].sort(([a], [b]) => a.localeCompare(b))) {
      if (nodes.length >= limit + 100) break
      const linked = ids.map((id) => map.get(id)).filter((n): n is Dot => !!n)
      if (!linked.length) continue
      const node: Dot = {
        id: '#' + tag,
        name: '#' + tag,
        caption: caption('#' + tag, 16),
        tag: true,
        degree: linked.length,
        radius: 5,
        folder: '',
        x: NaN,
        y: NaN,
        w: Math.min(57, tag.length * 3.4 + 12),
      }
      nodes.push(node)
      for (const source of linked) edges.push({ source, target: node })
    }
  const order = new Map(nodes.map((n, i) => [n.id, i]))
  for (const e of edges)
    if (!e.target.tag && order.get(e.source.id)! > order.get(e.target.id)!) {
      const from = e.source
      e.source = e.target
      e.target = from
    }
  edges.sort(
    (a, b) =>
      order.get(a.source.id)! - order.get(b.source.id)! ||
      order.get(a.target.id)! - order.get(b.target.id)!,
  )
  const center = map.get(focus ?? current ?? '')
  if (center) {
    center.fx = 0
    center.fy = 0
  }
  const link = forceLink<Dot, Edge>(edges)
    .distance((e) => (e.target.tag ? 102 : 148))
    .strength(0.5)
  const sim = forceSimulation<Dot>(nodes)
    .force('link', link)
    .force('repel', forceManyBody().strength(-630))
    .force(
      'fit',
      forceCollide<Dot>()
        .radius((n) => (n.tag ? 46 : 44 + n.radius))
        .iterations(2),
    )
    .force('x', forceX(0).strength(0.05))
    .force('y', forceY(0).strength(0.097))
    .force('center', forceCenter(0, 0).strength(0.12))
    .stop()
  sim.tick(nodes.length > 100 ? 78 : 172)
  const roomX = Math.max(40, Math.min(655, width * 0.5 - (portrait ? 53 : 112)))
  const roomY = Math.max(30, Math.min(515, height * 0.5 - (portrait ? 53 : 61)))
  let extentX = 1,
    extentY = 1
  for (const n of nodes) {
    if (height > width) [n.x, n.y] = [n.y, n.x]
    extentX = Math.max(extentX, Math.abs(n.x))
    extentY = Math.max(extentY, Math.abs(n.y))
  }
  for (const n of nodes) {
    n.x *= Math.min(2.35, roomX / extentX)
    n.y *= Math.min(1.5, roomY / extentY)
  }
  if (nodes.length <= 25 && edges.length < 64) untangle(nodes, edges, center)
  // Relax label-sized boxes after projection. This also handles narrow portrait
  // layouts, where a circle collision alone often leaves two titles touching.
  if (!dense) {
    for (let iteration = 0; iteration < 45; iteration++) {
      for (let i = 0; i < nodes.length; i++) {
        const a = nodes[i]
        for (let j = i + 1; j < nodes.length; j++) {
          const b = nodes[j]
          const dx = a.x - b.x,
            dy = a.y - b.y
          const overlapX = a.w + b.w + (portrait ? 5 : 21) - Math.abs(dx)
          const overlapY = a.radius + b.radius + (crowded ? 26 : portrait ? 33 : 47) - Math.abs(dy)
          if (overlapX <= 0 || overlapY <= 0) continue
          const pushX = overlapX < overlapY ? (dx < 0 ? -1 : 1) * overlapX * 0.55 : 0
          const pushY = overlapX >= overlapY ? (dy < 0 ? -1 : 1) * overlapY * 0.55 : 0
          if (a !== center) {
            a.x += pushX
            a.y += pushY
          }
          if (b !== center) {
            b.x -= pushX
            b.y -= pushY
          }
        }
        const mx = Math.max(0, width * 0.5 - a.w - (portrait ? 7 : 28))
        const my = Math.max(0, height * 0.5 - a.radius - (portrait ? 27 : 33))
        a.x = Math.min(mx, Math.max(-mx, a.x))
        a.y = Math.min(my, Math.max(-my, a.y))
      }
    }
  }
  if (nodes.length <= 70 && edges.length < 175)
    for (const edge of edges) edge.bend = route(edge, nodes)
  return { nodes, edges, total: items.length, compact, dense }
}

export function line(a: Dot, b: Dot, amount: number) {
  const dx = b.x - a.x,
    dy = b.y - a.y
  const bend = amount * Math.min(0.2, 54 / Math.max(1, Math.hypot(dx, dy)))
  return (
    'M' +
    a.x +
    ' ' +
    a.y +
    ' Q' +
    ((a.x + b.x) * 0.5 - dy * bend) +
    ' ' +
    ((a.y + b.y) * 0.5 + dx * bend) +
    ' ' +
    b.x +
    ' ' +
    b.y
  )
}

// Use stable slots from the force simulation. Swap unrelated notes only when
// the result has fewer ambiguous crossings or passes through fewer nodes.
function untangle(nodes: Dot[], edges: Edge[], center?: Dot) {
  function side(a: Dot, b: Dot, c: Dot) {
    return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
  }
  function cost() {
    let penalty = 0
    for (let i = 0; i < edges.length; i++) {
      const { source: a, target: b } = edges[i]
      const dx = b.x - a.x,
        dy = b.y - a.y
      const length = dx * dx + dy * dy
      penalty += length / 100000
      for (let j = 0; j < i; j++) {
        const { source: c, target: d } = edges[j]
        if (a === c || a === d || b === c || b === d) continue
        if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) penalty += 8
      }
      for (const n of nodes) {
        if (n === a || n === b) continue
        const t = ((n.x - a.x) * dx + (n.y - a.y) * dy) / (length || 1)
        if (t <= 0 || t >= 1) continue
        const x = n.x - a.x - dx * t,
          y = n.y - a.y - dy * t
        penalty += Math.max(0, 1 - (x * x + y * y) / (n.radius + 44) ** 2) * 7
      }
    }
    return penalty
  }
  function swap(a: Dot, b: Dot) {
    const x = a.x,
      y = a.y
    a.x = b.x
    a.y = b.y
    b.x = x
    b.y = y
  }
  let best = cost()
  for (let turn = 0; turn < 4; turn++) {
    let changed = false
    for (let i = 0; i < nodes.length; i++) {
      const a = nodes[i]
      if (a === center) continue
      for (let j = 0; j < i; j++) {
        const b = nodes[j]
        if (b === center) continue
        swap(a, b)
        const candidate = cost()
        if (candidate < best - 0.01) {
          best = candidate
          changed = true
        } else swap(a, b)
      }
    }
    if (!changed) break
  }
}

function route({ source: a, target: b }: Edge, nodes: Dot[]) {
  let best = Infinity,
    curve = 0
  const dx = b.x - a.x,
    dy = b.y - a.y
  const length = Math.hypot(dx, dy) || 1
  const scale = Math.min(0.2, 54 / length)
  for (const amount of [0.61, -0.61, 1.3, -1.3, 0.16, -0.16, 2.1, -2.1]) {
    let penalty = (Math.abs(amount) - 0.61) ** 2 * 2
    for (const n of nodes) {
      if (n === a || n === b) continue
      for (let t = 0.06; t < 1; t += 0.064) {
        const offset = 2 * (1 - t) * t * amount * scale
        const x = a.x + dx * t - dy * offset - n.x,
          y = a.y + dy * t + dx * offset - n.y
        if (Math.abs(x) < n.radius + 12 && Math.abs(y) < n.radius + 12) penalty += 12
        if (Math.abs(x) < n.w + 6 && y > n.radius && y < n.radius + 34) penalty += 4
      }
    }
    if (penalty < best) {
      best = penalty
      curve = amount
    }
    if (best === 0) break
  }
  return curve
}
