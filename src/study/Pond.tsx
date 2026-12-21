import { useEffect, useRef } from 'react'

type Point = { x: number; y: number }
type Wave = Point & { at: number }
type Canvas = CanvasRenderingContext2D
const { sin, cos, PI, hypot, min, max } = Math
const tau = PI * 2
const w = 410,
  h = 300

function ellipse(ctx: Canvas, point: Point, x: number, y: number, angle: number, paint: string) {
  ctx.fillStyle = paint
  ctx.beginPath()
  ctx.ellipse(point.x, point.y, x, y, angle, 0, tau)
  ctx.fill()
}
function thread(ctx: Canvas, points: Point[], color: string, width: number, fill?: string) {
  ctx.beginPath()
  ctx.moveTo(points[0].x, points[0].y)
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i],
      next = points[i + 1]
    ctx.quadraticCurveTo(p.x, p.y, (p.x + next.x) / 2, (p.y + next.y) / 2)
  }
  ctx.lineTo(points.at(-1)!.x, points.at(-1)!.y)
  if (fill) {
    ctx.closePath()
    ctx.fillStyle = fill
    ctx.fill()
  }
  if (width) {
    ctx.lineWidth = width
    ctx.strokeStyle = color
    ctx.stroke()
  }
}

// The spine follows the swimming path by distance. Its oscillation travels from
// the shoulders down to the caudal fin, so the fish flexes through a turn.
function koi(ctx: Canvas, t: number, offset: number, dark: boolean, waves: Wave[]) {
  const pearl = offset === 0
  let a = t * 0.243 - 1.65 + offset + 0.118 * sin(0.52 * t + offset)
  const rx = 110 + 9 * sin(0.46 * t + offset),
    ry = 83 + 7 * cos(0.35 * t + offset)
  let beat = t * 2.35 + offset * 3 + sin(0.9 * t)
  let flinch = 0
  for (const wave of waves) {
    const d = hypot(rx * cos(a) - wave.x, ry * sin(a) - wave.y)
    const age = t - wave.at
    flinch += max(0, 1 - d / 94) * sin(min(PI, age * 2.7)) * 0.27
  }
  flinch = min(0.42, flinch)
  a += flinch
  beat += flinch * 5
  const spine: (Point & { nx: number; ny: number })[] = []
  const length = pearl ? 107 : 96
  // Each step advances two percent of the body length. Scale markings, gills,
  // barbels and fins share these moving tangent frames.
  for (let i = 0; i < 78; i++) {
    const u = i * 0.02
    const sway =
      (0.9 + 12 * u * u) * sin(beat - 5.3 * u) + u * 2.2 * sin(beat * 0.41) + flinch * (1 - u) * 30
    const dx = -rx * sin(a),
      dy = ry * cos(a),
      speed = hypot(dx, dy)
    const nx = dy / speed,
      ny = -dx / speed
    spine.push({ x: rx * cos(a) + nx * sway, y: ry * sin(a) + ny * sway, nx, ny })
    a -= (0.02 * length) / speed
  }
  for (let i = 1; i < spine.length - 1; i++) {
    const q = spine[i - 1],
      r = spine[i + 1],
      dx = r.x - q.x,
      dy = r.y - q.y,
      d = max(0.01, hypot(dx, dy))
    spine[i].nx = -dy / d
    spine[i].ny = dx / d
  }
  const at = (u: number, b = 0): Point => {
    const f = max(0, min(76, u * 50)),
      i = Math.floor(f),
      p = spine[i],
      q = spine[i + 1],
      l = f - i
    return {
      x: p.x + (q.x - p.x) * l + b * (p.nx + (q.nx - p.nx) * l),
      y: p.y + (q.y - p.y) * l + b * (p.ny + (q.ny - p.ny) * l),
    }
  }
  const side = (u: number) =>
    (pearl ? 1 : 0.9) *
    (3 + 14.2 * Math.pow(max(0, sin(PI * u)), 0.82) * (1.56 - u * 1.35)) *
    min(1, Math.sqrt(u * 12))
  const charcoal = !pearl && !dark
  const ink = charcoal ? '#252f32' : pearl ? '#8f5c3a' : '#879393'
  const base = charcoal ? '#354044' : pearl ? '#f0e2c8' : '#cadae0'
  const patch = pearl ? '#cf3e21' : charcoal ? '#151d21' : '#f7f3e7'
  const heavy = pearl ? '#b43114' : charcoal ? '#10181a' : '#8c9795'
  const fins = charcoal ? '#435153' : pearl ? (dark ? '#e7d7b8' : '#c3ab85') : '#cfdbd9'
  const line = dark ? '#eee5d3' : '#292b2a'
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  // Overlapping, translucent lobes and fine rays of the fan.
  for (const s of [-1, 1]) {
    const flap = sin(beat - 5.8) * s
    const end = 1.35 + 0.053 * flap
    const span = 17 + 4 * flap
    thread(
      ctx,
      [
        at(0.89, s * 2),
        at(1.05, s * 4),
        at(1.15, s * 13),
        at(end - 0.08, s * span),
        at(end + 0.07, s * (span - 4)),
        at(end - 0.02, s * (span - 7)),
        at(1.27, s * 4),
        at(1.21, -s * 1),
        at(0.98, -s * 1),
      ],
      fins + '88',
      0.55,
      fins + '48',
    )
    for (let i = 0; i < 14; i++) {
      const v = i / 13
      thread(
        ctx,
        [
          at(0.93, s * (0.5 + v * 1.8)),
          at(1.06, s * (1 + 4 * v)),
          at(1.16 + 0.1 * v, s * v * (span - 1)),
          at(1.2 + (end - 1.17) * v, s * (span - 4) * v),
        ],
        fins + (i % 3 ? '76' : 'ba'),
        0.36 + (i % 3) * 0.15,
      )
    }
    // Pectoral fins spread on the power stroke and fold on recovery.
    for (const [u, scale] of [
      [0.25, 1],
      [0.62, 0.58],
    ]) {
      const open = scale * (12 + 4 * cos(beat + 0.35 * s - u))
      const origin = side(u) - 3
      const ray = (p: number, b: number) => at(u + p * scale, s * (origin + b * open))
      thread(
        ctx,
        [
          ray(0, 0),
          ray(0.08, 0.98),
          ray(0.18, 1.31),
          ray(0.28, 1.27),
          ray(0.23, 0.94),
          ray(0.205, 0.31),
          ray(0.09, -0.45),
        ],
        fins + 'ac',
        0.52,
        fins + '4f',
      )
      for (let j = 0; j <= 9; j++) {
        const f = j / 9
        thread(
          ctx,
          [ray(0.014 * f, 0), ray(0.12, 0.2 + f), ray(0.19 + 0.067 * f, 0.23 + 1.01 * f)],
          fins + 'a2',
          0.46,
        )
      }
    }
  }
  const outline = spine
    .slice(0, 51)
    .map((_, i) => at(i * 0.02, side(i * 0.02)))
    .concat(spine.slice(0, 51).map((_, i) => at(1 - i * 0.02, -side(1 - i * 0.02))))
  ctx.save()
  thread(ctx, outline, ink + '91', 0.7, base)
  ctx.clip()
  thread(ctx, [at(0.02, 0), at(0.26, 0), at(0.52, 0), at(0.94, 0)], '#fff9e42d', 13)
  // Seed the ink pools in body coordinates, keeping the individual marks
  // attached to the same scale as the animal turns.
  const pools = pearl
    ? [
        [0.13, -1, 9.3],
        [0.23, 1, 7],
        [0.32, 10, 7],
        [0.4, 6, 8.5],
        [0.49, -4, 9],
        [0.51, -13, 7.3],
        [0.66, 6, 7.6],
        [0.76, 3, 6.6],
        [0.84, -5, 4.7],
        [0.94, 1, 2.1],
      ]
    : [
        [0.1, 2, 7.4],
        [0.2, 1, 10],
        [0.32, -8, 8.9],
        [0.43, 0, 9],
        [0.51, 7, 9],
        [0.65, -4, 8],
        [0.72, -2, 7],
        [0.87, 4, 5],
      ]
  for (let i = 0; i < pools.length; i++) {
    const [u, b, r] = pools[i]
    ellipse(ctx, at(u, b), r, r, 0, patch + 'ea')
    for (let k = 0; k < 8; k++) {
      const f = 4.71 * i + k * 6.86
      const d = (0.5 + 0.45 * cos(f * 1.75)) * r
      const rr = r * (0.18 + 0.16 * sin(f * 2.3))
      ellipse(
        ctx,
        at(u + (d * cos(f)) / length, b + d * sin(f)),
        rr,
        rr,
        0,
        k % 2 ? heavy + '93' : patch + 'd3',
      )
    }
  }
  for (let i = 0; i < 17; i++) {
    const u = 0.29 + i * 0.038
    const count = Math.floor(side(u) / 3.45)
    for (let k = -count; k <= count; k++) {
      const b = k * 3.45 + (i % 2) * 1.75
      const shade = sin(i * 3.56 + k * 12.623)
      thread(
        ctx,
        [at(u, b - 1.7), at(u + 0.028, b), at(u, b + 1.7)],
        shade > 0.8 ? '#fffbd481' : shade < -0.65 ? heavy + '4c' : '#fef4d34a',
        shade > 0.8 ? 0.94 : 0.5,
      )
    }
  }
  for (const s of [-1, 1]) {
    thread(
      ctx,
      [at(0.04, s * 4), at(0.24, s * 17), at(0.54, s * 14), at(0.92, s * 4)],
      ink + '38',
      3.3,
    )
    thread(ctx, [at(0.24, s * 15), at(0.264, s * 11), at(0.24, s * 7)], ink + 'b1', 0.58)
    thread(ctx, [at(0.05, s * 4), at(0.08, s * 6), at(0.17, s * 6.7)], '#fffae39e', 0.7)
  }
  thread(ctx, [at(0.31), at(0.53, -0.42), at(0.86)], '#fffee26a', 1.8)
  ctx.restore()
  thread(
    ctx,
    [at(0.35), at(0.39, 1), at(0.54, 4), at(0.72, 2), at(0.81), at(0.57), at(0.38)],
    line + '44',
    0.38,
    base + 'a0',
  )
  for (let k = 0; k < 7; k++)
    thread(ctx, [at(0.4 + 0.039 * k), at(0.48 + 0.038 * k, 2.6)], ink + '77', 0.44)
  for (const s of [-1, 1]) {
    const eye = at(0.106, s * (side(0.106) - 1.2))
    ellipse(ctx, eye, 2.22, 2.22, 0, '#967243')
    ellipse(ctx, eye, 1.54, 1.54, 0, '#151817')
    ellipse(ctx, { x: eye.x - 0.44, y: eye.y - 0.5 }, 0.6, 0.6, 0, '#fff7de')
    thread(
      ctx,
      [at(0.02, s * 4), at(0.008, s * 9), at(0.025, s * 12), at(0.06, s * 13.8)],
      line + '9c',
      0.48,
    )
  }
  thread(ctx, [at(0.012, -3.3), at(0.002, 0), at(0.012, 3.3)], heavy, 0.9)
}

function scene(ctx: Canvas, t: number, dark: boolean, waves: Wave[]) {
  ctx.clearRect(-w / 2, -h / 2, w, h)
  const ink = dark ? '#d5e0dc' : '#617d74'
  function ring(
    x: number,
    y: number,
    r: number,
    angle: number,
    a: number,
    span: number,
    stretch = 0.83,
  ) {
    ctx.beginPath()
    ctx.ellipse(x, y, r, r * stretch, -0.18, angle, angle + span)
    ctx.globalAlpha = a
    ctx.strokeStyle = ink
    ctx.lineWidth = 0.85
    ctx.stroke()
    ctx.globalAlpha = 1
  }
  for (let i = 0; i < 10; i++) {
    const a = 3.04 * i + 0.04 * t
    const r = 89 + 6.9 * i + 3 * sin(0.68 * t + i * 0.54)
    ring(0, 0, r, a, 0.22 - 0.012 * i, 1.3 + 0.62 * sin(i * 7.1))
    ring(0, 0, r + 2.6, a + 0.42, 0.13 - 0.007 * i, 1.1)
  }
  for (const [x, y, delay] of [
    [-133, -63, 0],
    [132, 50, 2.1],
    [-28, 8, 4.4],
  ]) {
    const p = ((t + delay) % 6.8) / 6.8
    for (let j = 0; j < 3; j++) ring(x, y, 1 + (30 + j * 9) * p, 0.2, (1 - p) * 0.33, tau, 0.69)
  }
  koi(ctx, t, PI - 0.16, dark, waves)
  koi(ctx, t, 0, dark, waves)
  for (let i = 0; i < 12; i++) {
    const a = i * 2.233 + 0.04 * t
    const r = i % 3 === 0 ? 48 : 154 + 12 * sin(i * 1.93)
    const p = {
      x: r * cos(a) + 1.4 * cos(t * 0.46 + i),
      y: r * 0.716 * sin(a) + 2.4 * sin(t * 0.4 + i),
    }
    ellipse(
      ctx,
      p,
      1.6 + (i % 4),
      1 + (i % 3) * 0.24,
      a + 0.5 * sin(i + t * 0.42),
      i % 4 ? '#d8603969' : '#bd4826b8',
    )
  }
  for (const wave of waves) {
    const p = (t - wave.at) / 1.7
    for (let j = 0; j < 3; j++) ring(wave.x, wave.y, 1 + (63 + 8 * j) * p, 0.1, (1 - p) * 0.48, tau)
  }
}

export function Pond({ paused = false }: { paused?: boolean } = {}) {
  const clock = useRef(0)
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const el = ref.current
    const c = el?.getContext('2d')
    if (!el || !c) return
    const reduced = matchMedia('(prefers-reduced-motion: reduce)')
    let last = 0,
      id = 0,
      t = clock.current,
      visible = false,
      waves: Wave[] = []
    function paint() {
      scene(c!, t, document.documentElement.dataset.theme === 'dark', waves)
    }
    function resize() {
      const scale = max(1, min(3, (el!.clientWidth / w) * Math.max(1.5, devicePixelRatio)))
      el!.width = Math.round(w * scale)
      el!.height = Math.round(h * scale)
      c!.setTransform(scale, 0, 0, scale, el!.width / 2, el!.height / 2)
      paint()
    }
    function frame(now: number) {
      if (!last || now - last >= 31) {
        t += last ? min((now - last) / 1000, 0.065) : 0
        last = now
        if (waves.length) waves = waves.filter((q) => t - q.at < 1.7)
        paint()
      }
      id = requestAnimationFrame(frame)
    }
    function play() {
      cancelAnimationFrame(id)
      last = 0
      if (paused || !visible || document.hidden || reduced.matches) {
        paint()
        return
      }
      id = requestAnimationFrame(frame)
    }
    function ripple(e: PointerEvent) {
      if (
        paused ||
        reduced.matches ||
        !visible ||
        (e.pointerType === 'touch' && e.type === 'pointermove')
      )
        return
      if (e.type === 'pointermove' && t - (waves.at(-1)?.at ?? -1) < 0.34) return
      const r = el!.getBoundingClientRect()
      waves = [
        ...waves.slice(-4),
        {
          x: ((e.clientX - r.left) / r.width - 0.5) * w,
          y: ((e.clientY - r.top) / r.height - 0.5) * h,
          at: t,
        },
      ]
    }
    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      play()
    })
    const ro = new ResizeObserver(resize)
    const mo = new MutationObserver(paint)
    io.observe(el)
    ro.observe(el)
    mo.observe(document.documentElement, { attributeFilter: ['data-theme'] })
    el.addEventListener('pointermove', ripple)
    el.addEventListener('pointerdown', ripple)
    document.addEventListener('visibilitychange', play)
    reduced.addEventListener('change', play)
    resize()
    return () => {
      clock.current = t
      cancelAnimationFrame(id)
      io.disconnect()
      ro.disconnect()
      mo.disconnect()
      el.removeEventListener('pointermove', ripple)
      el.removeEventListener('pointerdown', ripple)
      document.removeEventListener('visibilitychange', play)
      reduced.removeEventListener('change', play)
    }
  }, [paused])
  return <canvas aria-hidden="true" className="study-pond" width={w} height={h} ref={ref} />
}
