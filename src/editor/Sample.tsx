import { Ink } from '../ai/Ink'

// A tiny typesetting sample. It uses no text or media from the current file.
export function Sample({ label }: { label: string }) {
  const row = (x: number, y: number, width: number, heavy = false) => (
    <path
      key={y + '-' + x}
      d={'M' + x + ' ' + y + 'h' + width}
      strokeWidth={heavy ? 2.45 : 1.55}
      strokeLinecap="round"
    />
  )
  const middle = (y: number, x = 6) => [
    row(x, y, 57 - x),
    row(x, y + 6, 47 - x),
    row(x, y + 12, 55 - x),
  ]
  const kind = label.slice(0, 7)
  function drawing() {
    if (kind === 'Heading') {
      const height = 21 - Number(label.slice(-1)) * 3
      return (
        <>
          <text x="5" y="18" fontFamily="var(--display)" fontWeight="580" fontSize={height}>
            Kyoto
          </text>
          <g opacity=".55">
            {row(6, 24, 51)}
            {row(6, 30, 30)}
          </g>
        </>
      )
    }
    switch (label) {
      case 'Text':
        return (
          <>
            {middle(10)}
            {row(6, 28, 21)}
            <path className="proof-tick" d="M31 24v8" />
          </>
        )
      case 'To-do list':
      case 'Numbered list':
      case 'Bulleted list':
        return [0, 1, 2].map((v) => (
          <g key={v} transform={'translate(0 ' + v * 10 + ')'}>
            {label.startsWith('To-') ? (
              <>
                <rect x="5" y="5" width="6.8" height="6.8" rx="1.75" />
                {v === 0 && <path className="proof-tick" d="M5.5 7.5l2 2 6-6" />}
              </>
            ) : label.startsWith('Bul') ? (
              <circle cx="9" cy="8" r="1.8" fill="currentColor" stroke="none" />
            ) : (
              <text x="6" y="11" fontSize="8.5" fontWeight="600">
                {v + 1}.
              </text>
            )}
            {row(17, 8, [37, 32, 41][v])}
          </g>
        ))
      case 'Quote':
        return (
          <>
            <path d="M6 4v30" className="proof-tick" />
            <text x="12" y="18" fontSize="16" fontFamily="var(--display)" fontStyle="italic">
              A walk
            </text>
            <text x="12" y="31" fontSize="15" fontFamily="var(--display)" fontStyle="italic">
              at dusk.
            </text>
          </>
        )
      case 'Code block':
        return (
          <g fontFamily="var(--mono)" fontSize="9.5">
            <text x="5" y="11">
              def f(x):
            </text>
            <text x="15" y="22" className="proof-tick">
              return
            </text>
            <text x="15" y="32">
              x ** 2
            </text>
          </g>
        )
      case 'Divider':
        return (
          <>
            <g opacity=".55">
              {row(6, 7, 43)}
              {row(6, 31, 34)}
            </g>
            <path d="M5 19H60" className="proof-tick" />
          </>
        )
      case 'Table':
        return (
          <>
            <rect x="6" y="5" width="53" height="28" rx="2" />
            <path d="M6 14H59M6 23H59M23 5V33M41 5V33" />
            <path className="proof-tick" d="M6 14H59" />
          </>
        )
      case 'Link to note':
        return (
          <>
            <circle cx="10" cy="24" r="4" fill="var(--canvas)" />
            <circle cx="54" cy="12" r="6" fill="var(--canvas)" />
            <path className="proof-tick" d="M14 24C31 24 31 12 48 12" />
          </>
        )
      case 'Equation':
        return (
          <text
            x="32"
            y="25"
            textAnchor="middle"
            fontSize="19"
            fontStyle="italic"
            fontFamily="var(--display)"
          >
            E = mc²
          </text>
        )
      case 'Today':
        return (
          <>
            <rect x="17" y="4" width="30" height="30" rx="3" />
            <path className="proof-tick" d="M17 11h30M24 2v5M40 2v5" />
            <text x="32" y="29" textAnchor="middle" fontFamily="var(--display)" fontSize="16">
              {new Date().getDate()}
            </text>
          </>
        )
      case 'Image':
        return (
          <image
            href="/art/great-wave-small.webp"
            height="38"
            width="64"
            preserveAspectRatio="xMidYMid slice"
          />
        )
    }
  }
  return (
    <span aria-hidden="true" key={label} className="insert-sample">
      {label === 'Ask AI' ? (
        <Ink />
      ) : (
        <svg
          viewBox="0 0 64 38"
          stroke="currentColor"
          strokeWidth="1.4"
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          {drawing()}
        </svg>
      )}
    </span>
  )
}
