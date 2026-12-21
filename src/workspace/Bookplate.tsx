import { memo } from 'react'

// For a note without a cover, draw an ink landscape from the title. All
// contours share a horizon. Varying their phases gives each page its own print.
export const Bookplate = memo(function Bookplate({ name }: { name: string }) {
  let seed = 127
  for (const char of name) seed = Math.imul(seed ^ char.codePointAt(0)!, 16777619) >>> 0
  const unit = (bit: number) => ((seed >>> bit) & 255) / 255
  const peak = 23 + unit(0) * 54,
    spread = 14 + unit(12) * 10
  const paths = Array.from({ length: 24 }, (_, i) => {
    const y = 52 + i * 2.7
    const swell = (x: number) => {
      const t = i / 23
      const summit = -Math.exp(-((x - peak + t * 13) ** 2) / (spread * spread))
      return (
        y +
        summit * (22 + unit(5) * 6) * (1 - t) ** 3 +
        Math.sin((x + y * unit(9)) * 0.095) * 2.3 +
        Math.sin(x * 0.056 + i * 0.185 + unit(6) * 4) * 4 +
        Math.sin(x * 0.31 + i * 0.09) * 0.75
      )
    }
    const coords = Array.from({ length: 52 }, (_, j) => {
      const x = j * 2 - 1
      return x + ',' + swell(x).toFixed(1)
    })
    return (
      <path
        key={i}
        d={'M' + coords.join(' L')}
        stroke="currentColor"
        fill="none"
        strokeWidth={(i % 7 === 0 ? 1 : 0.6) + unit(i) * 0.45}
        opacity={Math.min(0.86, 0.43 + i * 0.034)}
      />
    )
  })
  return (
    <svg className="bookplate" viewBox="0 0 100 100" aria-hidden="true">
      <circle
        cx={peak < 50 ? 69 : 30}
        cy={23 + unit(7) * 9}
        r={8 + unit(10) * 5}
        fill="var(--accent)"
        opacity=".91"
      />
      {paths}
    </svg>
  )
})
