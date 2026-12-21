import { Artwork } from '../workspace/Covers'

// One of the note's own prints wraps round a shallow porcelain bowl.
// The rim, foot and different trails of steam move independently.
export function Vessel({ cover, y }: { cover?: string; y?: number }) {
  return (
    <div className="recipe-vessel" aria-hidden="true">
      <svg viewBox="0 0 260 182" fill="none" strokeLinecap="round" strokeLinejoin="round">
        <g className="bowl-steam" stroke="currentColor">
          <path pathLength="100" d="M92 80C79 58 124 59 103 27" />
          <path pathLength="100" d="M127 76C103 55 155 43 128 9" />
          <path pathLength="100" d="M153 75C144 61 176 53 158 29" />
        </g>
        <circle cx="170" cy="69" r="23" fill="var(--accent)" />
        <path d="M126 101L243 40M118 103L235 31" stroke="var(--ink)" strokeWidth="3" />
        <path d="M129 100L243 40L244 42ZM119 105L234 29L236 32Z" fill="var(--ink)" />
        <path
          d="M103 153Q127 146 154 153L153 162Q130 168 104 162Z"
          fill="var(--canvas)"
          stroke="var(--ink)"
          strokeWidth="1.45"
        />
        <path d="M104 159Q125 164 152 160" stroke="var(--ink)" strokeWidth="1.4" />
        <ellipse
          cx="130"
          cy="92"
          rx="88"
          ry="10"
          stroke="var(--ink)"
          strokeWidth="1.4"
          fill="var(--paper)"
        />
        <ellipse
          cx="130"
          cy="94"
          rx="80"
          ry="7"
          stroke="var(--ink)"
          strokeWidth=".8"
          fill="#db995a"
        />
        <g stroke="#fff1ce" strokeWidth="1.35">
          <path d="M86 96q18-12 44-1t51-2M70 94q25-7 45 1t55-3M110 100q0-12 42-7t43 1" />
        </g>
        <path
          d="M55 92q14-17 32 0q-17 6-32 0M79 87q13-19 18-11l7 14z"
          fill="#405947"
          stroke="#264738"
        />
        <g stroke="#334832" fill="#93a558">
          <ellipse cx="138" cy="89" rx="6" ry="2" />
          <ellipse cx="156" cy="93" rx="5" ry="2" />
          <ellipse cx="148" cy="86" rx="4" ry="2" />
        </g>
      </svg>
      <div className="recipe-porcelain">
        <Artwork id={cover || 'katakura'} y={y} />
      </div>
      <svg
        viewBox="0 0 260 182"
        fill="none"
        stroke="var(--ink)"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path strokeWidth="1.6" d="M42 92C42 106 218 106 218 92Q200 157 130 157Q60 157 42 92Z" />
        <path strokeWidth="2" d="M45 99C61 110 196 111 215 99" />
        <path strokeWidth="1" d="M47 103C63 113 196 114 213 103M82 144Q126 165 179 143" />
        <g strokeWidth=".85">
          {Array.from({ length: 15 }, (_, i) => (
            <path
              key={i}
              opacity={0.35 - i * 0.015}
              d={'M' + (52 + i * 2) + ' 110 q4 ' + (8 + i * 0.55) + ' 17 ' + (19 + i * 0.85)}
            />
          ))}
        </g>
        <path strokeWidth="1.1" d="M60 164h54m12 .5l74-.4m-52 4h27m-67 .1l-40-.3" opacity=".53" />
      </svg>
    </div>
  )
}
