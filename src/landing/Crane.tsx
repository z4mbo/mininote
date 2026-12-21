import { useEffect, useRef } from 'react'

// Hinge the two paper wings along the shoulders. Project the span into the
// viewer's plane, so the folds and the woodblock print travel together.
function hinge(side: 1 | -1, angle: number) {
  const horizontal = Math.cos(angle) * side
  const dx = horizontal * 0.34
  const dy = horizontal * 0.43 - Math.sin(angle) * 0.9
  return (
    'matrix(1 0 ' +
    dx +
    ' ' +
    dy +
    ' ' +
    (side === 1 ? 173 : 169) +
    ' ' +
    (side === 1 ? 204 : 183) +
    ')'
  )
}
const nearAngle = -0.09,
  farAngle = 0.47
const wave = 'url(#fold-print)'
const grain = 'url(#fold-grain)'
function PaperStar() {
  const points = Array.from({ length: 10 }, (_, i) => {
    const angle = (Math.PI * i) / 5
    const radius = i % 2 ? 10.3 : 24
    return (Math.sin(angle) * radius).toFixed(2) + ',' + (-Math.cos(angle) * radius).toFixed(2)
  })
  const colors = [
    '#c34525',
    '#bb4321',
    '#e55f36',
    '#af391d',
    '#d54e29',
    '#b73f23',
    '#e9693f',
    '#d34e2a',
    '#f0734a',
    '#e85c2c',
  ]
  return (
    <g transform="translate(0 82)">
      <polygon points={points.join(' ')} fill="#c14220" />
      {points.map((point, i) => (
        <path key={point} d={'M0 0L' + point + ' ' + points[(i + 1) % 10] + 'Z'} fill={colors[i]} />
      ))}
      <polygon points={points.join(' ')} fill={grain} opacity=".22" />
    </g>
  )
}

export function Crane() {
  const root = useRef<SVGSVGElement>(null)
  const bird = useRef<SVGGElement>(null)
  const near = useRef<SVGGElement>(null)
  const far = useRef<SVGGElement>(null)
  const thread = useRef<SVGGElement>(null)
  const pool = useRef<SVGGElement>(null)
  useEffect(() => {
    const svg = root.current!
    const section = svg.closest('section')!
    const button = section.querySelector<HTMLAnchorElement>('.github-star')!
    const reduced = matchMedia('(prefers-reduced-motion: reduce)')
    let visible = false,
      entered = false,
      frame = 0,
      last = 0,
      flight = 0,
      hover = false
    let lift = 0,
      swing = 0,
      velocity = 0
    function paint(time: number) {
      frame = 0
      const dt = Math.max(0.001, Math.min(0.04, (time - last) / 1000))
      last = time
      const beating = flight > 0 ? Math.sin(flight * 6.28) * Math.sin(flight * 1.57) : 0
      const target = hover ? 1 : 0
      const before = lift
      lift += (target - lift) * (1 - Math.exp(-dt * 5.7))
      const pull = lift * 0.35 + ((lift - before) / dt) * 0.14 + beating * 0.13
      velocity += ((pull - swing) * 30 - velocity * 3.4) * dt
      swing += velocity * dt
      const height = lift * 11 - beating * 3
      const tilt = -lift * 3 + beating * 0.7
      // The return stroke stays shallow enough to clear the water.
      const beat = beating * (0.142 + 0.067 * beating) + lift * 0.14
      bird.current!.setAttribute(
        'transform',
        'translate(' + -lift * 5 + ' ' + -height + ') rotate(' + tilt + ' 235 194)',
      )
      near.current!.setAttribute('transform', hinge(1, nearAngle + beat))
      far.current!.setAttribute('transform', hinge(-1, farAngle + beat))
      thread.current!.setAttribute('transform', 'rotate(' + -swing * 48 + ')')
      pool.current!.setAttribute(
        'transform',
        'translate(248 342) scale(' + (1 - height * 0.007) + ' 1)',
      )
      flight = Math.max(0, flight - dt)
      if (
        flight > 0 ||
        Math.abs(velocity) + Math.abs(swing - target * 0.35) + Math.abs(lift - target) > 0.002
      )
        wake()
    }
    function wake() {
      if (visible && !reduced.matches && !document.hidden && !frame)
        frame = requestAnimationFrame(paint)
    }
    function respond() {
      const was = hover
      hover = button.matches(':hover,:focus-visible') || svg.matches(':hover')
      if (hover && !was && !flight) flight = 2
      wake()
    }
    function stop() {
      cancelAnimationFrame(frame)
      frame = 0
      if (!reduced.matches) {
        wake()
        return
      }
      flight = lift = velocity = swing = 0
      bird.current!.removeAttribute('transform')
      thread.current!.removeAttribute('transform')
      pool.current!.setAttribute('transform', 'translate(248 342)')
      near.current!.setAttribute('transform', hinge(1, nearAngle))
      far.current!.setAttribute('transform', hinge(-1, farAngle))
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        visible = entry.isIntersecting && entry.intersectionRatio > 0.25
        if (visible && !entered) {
          flight = 2
          entered = true
        }
        if (visible) wake()
        else stop()
      },
      { threshold: [0, 0.25, 0.26] },
    )
    observer.observe(svg)
    const events = ['pointerenter', 'pointerleave', 'focus', 'blur']
    for (const node of [button, svg])
      for (const event of events) node.addEventListener(event, respond)
    reduced.addEventListener('change', stop)
    document.addEventListener('visibilitychange', wake)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      reduced.removeEventListener('change', stop)
      document.removeEventListener('visibilitychange', wake)
      for (const node of [button, svg])
        for (const event of events) node.removeEventListener(event, respond)
    }
  }, [])
  return (
    <svg ref={root} className="folded-crane" viewBox="0 0 510 379" aria-hidden="true">
      <defs>
        <pattern
          id="fold-print"
          width="270"
          height="230"
          x="-29"
          y="-6"
          patternUnits="userSpaceOnUse"
          viewBox="0 0 270 230"
          preserveAspectRatio="none"
        >
          <image
            href="/art/great-wave-small.webp"
            x="-6"
            y="-7"
            width="350"
            height="246"
            preserveAspectRatio="xMidYMid slice"
          />
        </pattern>
        <pattern id="fold-grain" width="110" height="110" patternUnits="userSpaceOnUse">
          <image href="/grain.svg" width="110" height="110" />
        </pattern>
      </defs>
      <g transform="translate(248 342)" ref={pool} fill="none" stroke="#766b52" strokeWidth=".7">
        <ellipse rx="146" ry="11" opacity=".17" strokeDasharray="230 75 110 30 88 30 50 42" />
        <ellipse rx="107" ry="6" opacity=".21" strokeDasharray="150 53 130 24 96" />
        <ellipse rx="61" ry="2.7" fill="#bcaf984a" stroke="none" />
        <path d="M-89 16q44 4 120 3m51-32h66m14 0h8M-179-7h29" opacity=".25" />
      </g>
      <g ref={bird}>
        <g transform="translate(41 189)">
          <g ref={thread} className="crane-string">
            <path
              d="M0 0C11 9 -5 19 0 39Q2 47 0 62"
              fill="none"
              stroke="#9e462b"
              strokeWidth=".95"
            />
            <PaperStar />
          </g>
        </g>
        {/* Tail, with a folded-under edge and a narrow strip of exposed paper. */}
        <path d="M249 194L475 84 292 218Z" fill="#24435c" />
        <path d="M252 193L475 84 306 182Z" fill="#e1cfac" />
        <path d="M277 214L475 84 311 204Z" fill="#172f47" />
        <path d="M249 194L475 84 292 218Z" fill={grain} opacity=".22" />
        <g ref={far} transform={hinge(-1, farAngle)}>
          <path d="M0 0L-13 68 80 206 151 72 114 0Z" fill="#304960" />
          <path d="M0 0L-13 68 80 206Z" fill="#fcf1d8" />
          <path d="M0 0L80 206 45 0Z" fill="#d5c09c" />
          <path d="M45 0L80 206 114 0Z" fill="#47637a" />
          <path d="M114 0L80 206 151 72Z" fill="#30465e" />
          <path d="M0 0L-13 68 80 206 151 72 114 0Z" fill={grain} opacity=".19" />
        </g>
        {/* The head is a reverse fold at the narrow end of the neck. */}
        <path d="M41 189L72 106 108 118 216 201 187 235 85 134Z" fill="#264155" />
        <path d="M41 189L72 106 85 134Z" fill="#1e3342" />
        <path d="M41 189L66 130 85 134Z" fill="#304c64" />
        <path d="M72 106L108 118 216 201Z" fill="#efe2c7" />
        <path d="M72 106L216 201 189 210 85 134Z" fill="#476579" />
        <path d="M85 134L189 210 187 235Z" fill="#193853" />
        <path d="M41 189L72 106 108 118 216 201 187 235 85 134Z" fill={grain} opacity=".23" />
        <path d="M159 198L231 141 328 191 251 257 185 233Z" fill="#172e40" />
        <path d="M159 198L231 141 239 210Z" fill="#f3e5c7" />
        <path d="M231 141L328 191 239 210Z" fill="#c6ad89" />
        <path d="M231 141L328 191 276 188Z" fill="#aa916d" />
        <path d="M159 198L231 141 328 191 251 257 185 233Z" fill={grain} opacity=".17" />
        <g ref={near} className="crane-wing" transform={hinge(1, nearAngle)}>
          <path d="M0 0L-12 73 79 210 162 64 129 0Z" fill="#e5d1a8" />
          <path d="M0 0L-12 73 79 210 162 64 129 0Z" fill={wave} />
          <path d="M0 0L-12 73 79 210Z" fill="#07182a" opacity=".42" />
          <path d="M0 0L79 210 39 0Z" fill="#fff4dd" opacity=".24" />
          <path d="M39 0L79 210 129 0Z" fill="#fff7df" opacity=".08" />
          <path d="M129 0L79 210 162 64Z" fill="#091e34" opacity=".26" />
          <path d="M0 0L79 210 129 0" fill="none" stroke="#fff4de" strokeWidth="1.1" opacity=".7" />
          <path d="M0 0L-12 73 79 210 162 64 129 0Z" fill={grain} opacity=".15" />
        </g>
      </g>
    </svg>
  )
}
