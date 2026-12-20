export function Ink({ busy = false }: { busy?: boolean }) {
  return (
    <svg
      className={'ink-symbol ' + (busy ? 'thinking' : '')}
      viewBox="0 0 64 64"
      fill="none"
      stroke="currentColor"
      aria-hidden="true"
    >
      {Array.from({ length: 11 }, (_, i) => (
        <ellipse
          key={i}
          cx="32"
          cy="32"
          rx={27 - i * 0.93}
          ry={10 + i * 0.18}
          transform={'rotate(' + (i * 14 - 60) + ' 32 32)'}
          strokeWidth={1.35 - i * 0.045}
          opacity={1 - i * 0.035}
        />
      ))}
    </svg>
  )
}
