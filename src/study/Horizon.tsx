import { memo } from 'react'

// Contour lines recede into the valley. The profile belongs to the question,
// and turning the paper reveals the far side of the ridge.
export const Horizon = memo(function Horizon({ question }: { question: string }) {
  let seed = 217
  for (const char of question.slice(0, 200))
    seed = Math.imul(seed ^ char.codePointAt(0)!, 16777619) >>> 0
  const p = seed % 31,
    q = seed % 19
  const shores = Array.from({ length: 24 }, (_, row) => {
    const depth = row / 23
    const points = []
    for (let i = 0; i <= 150; i++) {
      const x = i * 4,
        u = x / 600
      const belly = Math.max(0, 1 - Math.abs(2 * u - 1))
      const distance = 1 - depth
      const left = Math.exp(-((x - 54 - p + depth * 56) ** 2) / 10500)
      const right = Math.exp(-((x - 496 - q + depth * 14) ** 2) / 10900)
      const ridge = left * 33 + right * 42 + 9 * Math.sin(x * 0.021 + depth * 3.1)
      const swell =
        Math.sin(x * 0.05 + depth * 4 + p) +
        0.5 * Math.sin(x * 0.101 + q + depth * 4.3) +
        0.29 * Math.sin(x * 0.287 + depth * 2.7) +
        0.21 * Math.sin(x * 0.49)
      const y =
        114 - distance * (26 + ridge * (1 - 0.79 * depth) + (4 * swell - 9 * belly) * (1 - depth))
      points.push(x + ',' + y.toFixed(1))
    }
    return (
      <path
        key={row}
        d={'M' + points.join('L')}
        fill="none"
        stroke="currentColor"
        strokeWidth={row % 5 ? 0.7 : 1}
        opacity={0.21 + 0.46 * depth}
      />
    )
  })
  return (
    <svg className="card-art" aria-hidden="true" viewBox="0 0 600 112" preserveAspectRatio="none">
      <g>{shores}</g>
      <circle cx={177 + p * 2} cy={43} r={13} fill="var(--accent)" />
      <path
        d="M343 42q6 -3 9 1q2-4 9-5 M364 31q4-1 6 1q2-4 7-4 M367 46q4-2 7 0q1-3 5-4"
        stroke="currentColor"
        fill="none"
        strokeWidth="1.15"
      />
    </svg>
  )
})
