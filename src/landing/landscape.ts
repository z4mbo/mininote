/** Coordinates follow the original ink painting. The camera stays fixed. */
const W = 1961,
  H = 802
const tau = Math.PI * 2
const { sin, cos, abs, min, max } = Math
const clip = (v: number) => min(1, max(0, v))
const fade = (v: number) => clip(v) * clip(v) * (3 - 2 * clip(v))
const bell = (v: number) => Math.exp(-v * v)
type Brush = CanvasRenderingContext2D
type Point = { x: number; y: number }

function randomSequence(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

function mist(seed: number) {
  // A small tile of fractal value noise for a single bank of low cloud.
  const source = randomSequence(seed)
  const canvas = document.createElement('canvas')
  const w = (canvas.width = 400),
    h = (canvas.height = 74)
  const ctx = canvas.getContext('2d')!
  const pixels = ctx.createImageData(w, h)
  const grid = Float32Array.from({ length: 256 * 96 }, source)
  function noise(x: number, y: number) {
    const row = (y | 0) * 256 + (x | 0),
      u = fade(x % 1),
      v = fade(y % 1)
    return (
      ((1 - u) * grid[row] + u * grid[row + 1]) * (1 - v) +
      ((1 - u) * grid[row + 256] + u * grid[row + 257]) * v
    )
  }
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let n = 0,
        s = 1
      for (let o = 0; o < 5; o++) {
        n += noise((x * s) / 43, (y * s) / 20) / s
        s *= 2
      }
      const p = (y * w + x) * 4
      pixels.data[p] = 255
      pixels.data[p + 1] = 249
      pixels.data[p + 2] = 239
      pixels.data[p + 3] =
        255 *
        clip(n * 0.96 - 0.31) *
        bell((y / h - 0.53 + n * 0.07) / 0.23) *
        sin((Math.PI * x) / w) ** 1.5
    }
  ctx.putImageData(pixels, 0, 0)
  return canvas
}

function wash(
  ctx: Brush,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
  power: number,
) {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(w, h)
  const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
  gradient.addColorStop(0, color)
  gradient.addColorStop(0.51, color)
  gradient.addColorStop(1, color + '00')
  ctx.globalAlpha = power
  ctx.fillStyle = gradient
  ctx.fillRect(-1, -1, 2, 2)
  ctx.restore()
}

function bird(
  ctx: Brush,
  x: number,
  y: number,
  r: number,
  angle: number,
  flap: number,
  opacity: number,
) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(angle)
  ctx.scale(r, r)
  ctx.globalAlpha = opacity
  ctx.fillStyle = '#48403a'
  // Bent elbows, tapered outer feathers and a lifted tail.
  const elbow = -2 + flap * 3.1,
    tip = -6 + flap * 9,
    span = 12 - abs(flap) * 1.6
  ctx.beginPath()
  ctx.moveTo(-span, tip + 2)
  ctx.bezierCurveTo(-8, tip + 1, -4, elbow - 2, 0, -0.8)
  ctx.bezierCurveTo(4, elbow - 2, 9, tip, span, tip - 0.5)
  ctx.quadraticCurveTo(7, elbow, 4, elbow + 1)
  ctx.quadraticCurveTo(2, 1, 0.6, 1.3)
  ctx.lineTo(-0.5, 3.8)
  ctx.lineTo(-2, 1.2)
  ctx.quadraticCurveTo(-5, elbow + 0.6, -span, tip + 2)
  ctx.fill()
  ctx.restore()
}

function pine(
  ctx: Brush,
  x: number,
  y: number,
  scale: number,
  angle: number,
  wind: number,
  phase: number,
) {
  // Needles fan out along a jointed branch. Only the ends give in the wind.
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(scale, abs(scale))
  ctx.rotate(angle + wind * 0.038)
  ctx.strokeStyle = '#4e463d'
  ctx.lineCap = 'round'
  ctx.lineWidth = 1.6
  ctx.globalAlpha = 0.72
  ctx.beginPath()
  ctx.moveTo(-5, 0)
  ctx.quadraticCurveTo(14, -2, 32, 1 + wind * 0.8)
  ctx.stroke()
  for (let j = 0; j < 5; j++) {
    ctx.save()
    ctx.translate(9 + j * 6, 1 + sin(j * 3.3 + phase) * 1.8 + wind * j * 0.2)
    ctx.rotate(0.1 + wind * (0.08 + j * 0.04) + sin(j) * 0.25)
    ctx.lineWidth = 0.85
    ctx.beginPath()
    for (let k = 0; k < 15; k++) {
      const a = k * 0.19 - 2.6
      const length = (4.8 + 3.1 * sin(k * 19 + phase + j)) * (0.82 + 0.38 * cos(j * 2.7))
      ctx.moveTo(0, 0)
      ctx.quadraticCurveTo(
        length * cos(a) * 0.5,
        length * sin(a) * 0.4,
        length * cos(a),
        length * sin(a),
      )
    }
    ctx.stroke()
    ctx.restore()
  }
  ctx.restore()
}

const boughs = [
  [348, 308, 1.38, 0.05],
  [307, 277, 1.08, -0.2],
  [207, 242, 1.2, 0.03],
  [157, 199, 1.72, 0.23],
  [89, 213, -1.5, 0.1],
  [202, 390, 1.3, 0.28],
  [257, 514, 1.55, 0.48],
  [215, 480, 1.36, 0.1],
  [177, 442, 0.95, 0.16],
  [1640, 506, -1.88, 0.34],
  [1754, 464, -1.37, 0.13],
  [1807, 418, -1.48, 0.33],
  [1870, 391, 1.4, 0.15],
  [1696, 667, -1.73, 0.12],
  [1773, 630, 0.92, 0.16],
  [1756, 603, -1.09, 0.1],
  [148, 356, 1.73, 0.18],
]
const shoals = [
  [233, 400, 580, 172, 0.83, 19],
  [38, 345, 530, 102, 0.46, -9],
  [75, 504, 620, 165, 0.85, 25],
  [295, 553, 655, 130, 0.91, -22],
  [918, 449, 685, 158, 0.74, 12],
  [1265, 351, 639, 110, 0.48, -19],
  [1173, 462, 650, 166, 0.91, -23],
  [1084, 564, 712, 123, 0.81, 32],
  [328, 604, 1413, 85, 0.76, 9],
]
const skyFlights = [
  { x: 201, y: 190, n: 4, s: 1.04, speed: 28, dy: -94, end: 412 },
  { x: 1440, y: 352, n: 6, s: 0.63, speed: 37, dy: -172, end: 2010 },
  { x: 335, y: 567, n: 3, s: 0.55, speed: 28, dy: -43, end: 753 },
]
const lakeY = 644
const isLake = (x: number, y: number) =>
  y > lakeY && y < 775 && x > 210 + (y - lakeY) * 1.22 && x < 1662 - (y - lakeY) * 1.45

type Ripple = Point & { born: number; size: number }
let fogTiles: HTMLCanvasElement[] | undefined
export function paintLandscape(canvas: HTMLCanvasElement, art: HTMLImageElement, evening: boolean) {
  const brush = canvas.getContext('2d')
  if (!brush) return
  const c: Brush = brush
  const pointer = { x: -1000, y: -1000 }
  const gust = { x: -1000, y: -1000, force: 0 }
  const ripples: Ripple[] = []
  const rand = randomSequence(397)
  const leaves = Array.from({ length: 38 }, (_, i) => ({
    x: i % 2 ? 108 + rand() * 173 : 1890 - rand() * 175,
    y: i % 2 ? 196 + rand() * 137 : 387 + rand() * 65,
    size: 1.1 + rand() * 3.2,
    duration: 7.5 + rand() * 10,
    phase: rand(),
    warm: i % 4 !== 0,
  }))
  const glints = Array.from({ length: 160 }, () => ({
    x: rand() * 1280 + 289,
    y: rand() * 122 + 643,
    len: rand() * 37 + 3,
    delay: rand() * tau,
  }))
  let clock = 0,
    frame = 0,
    last = 0,
    visible = false,
    active = false,
    lastRipple = -10
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const dataSaver = !!(navigator as Navigator & { connection?: { saveData: boolean } }).connection
    ?.saveData
  const inRange = (x: number, y: number) => bell(Math.hypot(x - pointer.x, y - pointer.y) / 186)
  function addRipple(x: number, y: number, size: number) {
    ripples.push({ x, y, born: clock + (evening ? 12 : 0), size })
    if (ripples.length > 10) ripples.shift()
    lastRipple = clock
  }
  function handlePointer(event: PointerEvent) {
    if (!active) return
    const box = canvas.getBoundingClientRect()
    const x = ((event.clientX - box.left) * W) / box.width
    const y = ((event.clientY - box.top) * H) / box.height
    const force = Math.min(1, Math.hypot(event.movementX, event.movementY) * 0.045)
    pointer.x = x
    pointer.y = y
    if (force || event.type === 'pointerdown') {
      gust.x = x
      gust.y = y
      gust.force = max(gust.force, event.type === 'pointerdown' ? 2 : force)
    }
    if (isLake(x, y) && (event.type === 'pointerdown' || clock - lastRipple > 0.23))
      addRipple(x, y, event.type === 'pointerdown' ? 1.5 : 0.85)
  }
  // Keep the sun and ferry in the same painting coordinates at both resolutions.
  function sample(
    x: number,
    y: number,
    w: number,
    h: number,
    dx: number,
    dy: number,
    dw = w,
    dh = h,
  ) {
    const sw = art.naturalWidth / W,
      sh = art.naturalHeight / H
    if (sw && sh) c.drawImage(art, x * sw, y * sh, w * sw, h * sh, dx, dy, dw, dh)
  }
  function paintSun(t: number) {
    const sx = 1597.8,
      sy = 347
    const warmth = inRange(sx, sy)
    const rise = 6.5 + sin(t * 0.19) * 6.5 + warmth * 8
    wash(c, sx, sy, 62, 47, '#fbefde', 1)
    wash(
      c,
      sx,
      sy - rise,
      106 + warmth * 28,
      89 + warmth * 14,
      '#f9a668',
      0.12 + 0.05 * sin(0.84 * t) + warmth * 0.15,
    )
    c.save()
    c.translate(sx, sy - rise)
    c.beginPath()
    c.arc(0, 0, 27.1, 0, tau)
    c.clip()
    sample(sx - 28, sy - 28, 56, 56, -28, -28, 56, 56)
    c.globalCompositeOperation = 'source-atop'
    c.fillStyle = 'rgba(236,91,36,' + (0.11 + warmth * 0.21) + ')'
    c.fillRect(-28, -28, 56, 56)
    c.restore()
    const cloudX = 1054 + ((t * 22) % 950)
    c.save()
    c.globalAlpha = 0.69
    c.drawImage(fogTiles![1], cloudX, sy - 30, 412, 60)
    c.restore()
  }
  function paintLake(t: number) {
    // Separate the ferry from the lake, then draw its moving reflection and wake.
    c.save()
    wash(c, 380, 660, 125, 37, '#efe0cc', 1)
    wash(c, 383, 685, 123, 50, '#efe0cc', 0.94)
    wash(c, 351, 642, 22, 32, '#eee0cc', 0.98)
    wash(c, 416, 651, 64, 26, '#eee0cc', 0.97)
    for (const g of glints) {
      const sparkle = 0.5 + 0.5 * sin(t * 1.7 + g.delay * 7)
      const x = g.x + sin(t * 0.64 + g.delay) * 14
      if (!isLake(x, g.y)) continue
      c.fillStyle = g.delay > 1 ? '#fffef9' : '#806645'
      c.globalAlpha = sparkle * (g.delay > 1 ? 0.62 : 0.18) * (0.42 + 0.58 * abs(cos(g.x * 0.37)))
      c.fillRect(x, g.y + 1.6 * sin(t * 1.9 + g.x), g.len * (0.5 + sparkle), 0.65 + sparkle * 0.6)
    }
    const interval = (t * 0.018 + 0.095) % 1
    const phase = Math.PI * interval
    const distance = 427 * (1 - cos(phase)) * 0.5
    const x = 385 + distance,
      y = 666 + distance * 0.062 + sin(t * 2.25) * 1.4
    const alpha = fade(interval / 0.075) * fade((1 - interval) / 0.31)
    c.globalAlpha = alpha
    c.translate(x, y)
    c.rotate(0.013 * sin(t * 2.25) + 0.005 * cos(t * 3))
    c.beginPath()
    c.moveTo(-42, -6)
    c.lineTo(-26, -6)
    c.lineTo(-26, -41)
    c.lineTo(-22, -41)
    c.lineTo(-22, -10)
    c.lineTo(-20, -10)
    c.lineTo(-17, -18)
    c.lineTo(16, -18)
    c.lineTo(22, -6)
    c.lineTo(27, -5)
    c.lineTo(65, -35)
    c.lineTo(67, -34)
    c.lineTo(31, -4)
    c.lineTo(43, -5)
    c.lineTo(41, 2)
    c.lineTo(26, 7)
    c.lineTo(-26, 7)
    c.closePath()
    c.save()
    c.clip()
    sample(331, 625, 112, 48, -44, -41, 112, 48)
    c.restore()
    c.globalAlpha = alpha * 0.48
    for (let k = 0; k < 16; k++) {
      const dx = sin(k * 0.58 + t * 2.9) * (1.6 + k * 0.17)
      sample(332, 673 + k * 1.36, 88, 1.42, -43 + dx, 7 + 1.38 * k, 88, 1.5)
    }
    c.lineWidth = 1.4
    c.strokeStyle = '#fffef9'
    for (let i = 0; i < 5; i++) {
      const p = (t * 0.43 + 0.2 * i) % 1
      c.globalAlpha = alpha * (1 - p) * 0.71
      c.beginPath()
      c.ellipse(-23 - p * 35, 6 + p * 4, 24 + p * 30, 2.4 + p * 4, 0, 0.2, Math.PI * 1.8)
      c.stroke()
    }
    c.restore()
    if (clock - lastRipple > 2.65) {
      const x = 1120 + rand() * 440
      addRipple(x, 658 + rand() * 61, 0.48 + rand() * 0.45)
    }
    for (const r of ripples) {
      const age = t - r.born
      if (age > 3.1) continue
      for (let j = 0; j < 3; j++) {
        const p = clip((age - j * 0.235) / 2.58)
        if (!p || p === 1) continue
        const a = (1 - (1 - p) ** 2) * r.size * 101
        c.beginPath()
        c.ellipse(r.x, r.y, a, a * 0.17, 0, 0.03, 6.18)
        c.lineWidth = 1.3
        c.strokeStyle = 'rgba(101,82,60,' + (1 - p) * 0.39 + ')'
        c.stroke()
        c.beginPath()
        c.ellipse(r.x, r.y + 1.8, a, a * 0.17, 0, 0, tau)
        c.strokeStyle = 'rgba(255,255,255,' + (1 - p) * 0.9 + ')'
        c.stroke()
      }
    }
  }
  function draw() {
    const t = clock + (evening ? 12 : 0)
    c.clearRect(0, 0, W, H)
    paintSun(t)
    for (const [i, [x, y, w, h, opacity, speed]] of shoals.entries()) {
      const travel = (t * speed + i * 144) % (w * 1.65)
      const ux = x + travel - Math.sign(speed) * w * 0.82
      const offset = 11 * sin(t * 0.4 + i * 8) + 18 * inRange(x + w * 0.5, y + h * 0.5)
      c.save()
      c.globalAlpha =
        opacity * fade(abs(travel) / (w * 0.4)) * fade((1.65 - abs(travel) / w) / 0.38)
      c.drawImage(fogTiles![i % 2], ux, y + offset, w, h)
      c.globalAlpha = opacity * (0.45 + 0.19 * cos(t * 0.81 + i))
      c.drawImage(fogTiles![(i + 1) % 2], x + cos(t * 0.18 + i) * 92, y + offset * 0.68, w, h)
      c.restore()
    }
    paintLake(t)
    for (const [i, flock] of skyFlights.entries()) {
      const range = flock.end - flock.x + 245
      const f = ((t * flock.speed + range * 0.35 + i * 42) % range) / range
      for (let j = 0; j < flock.n; j++) {
        const wingPhase = t * (4.8 + i) + j * 2.2 + i * 0.89
        const span = flock.s * (0.65 + 0.37 * abs(cos(j * 12.23)))
        const glide = sin(t * 0.39 + j * 0.24 + i * 0.67)
        let x = flock.x - 164 + range * f - j * 32 * flock.s + cos(t * 0.6 + j) * 7
        let y = flock.y + f * flock.dy + glide * 11 + (j % 2 ? 1 : -1) * j * 12 * flock.s
        const near = inRange(x, y)
        y -= near * (48 + 8 * cos(j))
        x += near * 18
        const flap = sin(wingPhase) * fade(glide + 0.45) * 0.83
        const clearOfType =
          i === 0
            ? fade((395 - x) / 100)
            : i === 1
              ? max(fade((x - 1515) / 90), fade((y - 310) / 86))
              : 1
        const transparency = clearOfType * fade(f * 7) * fade((1 - f) * 6) * (i === 2 ? 0.51 : 0.78)
        bird(
          c,
          x,
          y,
          span * (1 + near * 0.32),
          -0.13 + glide * 0.12 - near * 0.42,
          flap,
          transparency,
        )
      }
    }
    for (const [i, [x, y, size, angle]] of boughs.entries()) {
      const wind = sin(t * 1.44 + i * 0.34) + 0.65 * cos(t * 2.8 - x * 0.012) + 1.55 * inRange(x, y)
      pine(c, x, y, size, angle, wind, i * 1.3)
    }
    for (const leaf of leaves) {
      const p = (t / leaf.duration + leaf.phase) % 1
      const offset = leaf.phase * 31.4
      const dir = leaf.x > 960 ? -1 : 1
      const flutter = p * 16 + offset
      const x = leaf.x + dir * (p * 230 + cos(flutter) * 64 * p + sin(p * 3.14) * 42)
      const y = leaf.y + 387 * p + sin(flutter * 0.74) * 21
      const distance = Math.hypot(x - gust.x, y - gust.y)
      const breeze = gust.force * bell(distance / 196)
      const tilt = sin(t * 3.1 + offset)
      c.save()
      c.translate(x + breeze * (x - gust.x) * 0.5, y + breeze * (y - gust.y) * 0.5)
      c.rotate(tilt * 1.4 + offset + flutter * 0.5 + breeze)
      c.scale(leaf.size, leaf.size * (0.21 + 0.68 * abs(sin(t * 3.9 + offset))))
      c.fillStyle = leaf.warm ? '#b16240' : '#65543b'
      c.globalAlpha = sin(Math.PI * p) * 0.63
      c.beginPath()
      c.moveTo(-1.75, 0)
      c.quadraticCurveTo(-0.4, -1.2, 1.7, -0.15)
      c.quadraticCurveTo(0.12, 1.4, -1.75, 0)
      c.fill()
      c.restore()
    }
  }
  function render(now: number) {
    if (!active) return
    const dt = (now - last) / 1000
    if (dt >= 1 / 32) {
      clock += Math.min(0.09, dt)
      last = now
      gust.force *= Math.exp(-dt * 2.25)
      draw()
    }
    frame = requestAnimationFrame(render)
  }
  function resize() {
    canvas.width = min(2390, Math.ceil(canvas.clientWidth * min(devicePixelRatio, 2)))
    canvas.height = Math.round(canvas.width * (H / W))
    c.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0)
    if (active) draw()
  }
  function sync() {
    const play =
      visible &&
      !reduced.matches &&
      !document.hidden &&
      !dataSaver &&
      art.complete &&
      art.naturalWidth > 0
    if (active === play) return
    active = play
    if (active) {
      fogTiles ??= [mist(998), mist(739)]
      last = performance.now()
      resize()
      frame = requestAnimationFrame(render)
    } else {
      cancelAnimationFrame(frame)
      if (reduced.matches) c.clearRect(0, 0, W, H)
    }
  }
  const visibility = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting
    sync()
  })
  const sizing = new ResizeObserver(resize)
  visibility.observe(canvas)
  sizing.observe(canvas)
  window.addEventListener('pointermove', handlePointer, { passive: true })
  window.addEventListener('pointerdown', handlePointer, { passive: true })
  reduced.addEventListener('change', sync)
  art.addEventListener('load', sync)
  document.addEventListener('visibilitychange', sync)
  return () => {
    active = false
    cancelAnimationFrame(frame)
    visibility.disconnect()
    sizing.disconnect()
    window.removeEventListener('pointermove', handlePointer)
    window.removeEventListener('pointerdown', handlePointer)
    reduced.removeEventListener('change', sync)
    art.removeEventListener('load', sync)
    document.removeEventListener('visibilitychange', sync)
  }
}
