import { useEffect, useRef, useState } from 'react'
import {
  ArrowUpRight,
  Check,
  ChevronRight,
  FileText,
  Folder,
  FolderOpen,
  Heading2,
  ListTodo,
  Quote,
} from 'lucide-react'
import { Ink } from '../ai/Ink'

// Everything in the illustration belongs to the same example notebook.
// Selection changes the illustration only. The tour above runs on its own.
const examples = [
  {
    key: 'ai',
    short: 'AI',
    name: 'Link ideas with AI',
    detail:
      'Ask AI to find the key ideas in a note. Choose which ones deserve a page of their own, then review the drafts and links before you save.',
  },
  {
    key: 'graph',
    short: 'Graph',
    name: 'Explore your graph',
    detail:
      'Type [[ to connect two notes. See what links back to a page, or trace a path between distant ideas and read the sentences that join them.',
  },
  {
    key: 'study',
    short: 'Study',
    name: 'Study what you write',
    detail:
      'Turn your notes into flashcards or a quiz. Review a few cards each day, return to a source or ask AI to explain an answer you missed.',
  },
  {
    key: 'write',
    short: 'Write',
    name: 'Write in blocks',
    detail:
      'Start with an empty page. Type / for a checklist, equation or table. Drag blocks into place, or switch to Markdown with one shortcut.',
  },
  {
    key: 'files',
    short: 'Files',
    name: 'Keep your files',
    detail:
      'Point Mininote at a folder on your computer. Each note is a plain Markdown file. Sync your vault through your own server or keep it offline.',
  },
] as const
function Prints({ spring = false }: { spring?: boolean }) {
  return (
    <div className="story-cut">
      <img
        loading="lazy"
        decoding="async"
        fetchPriority="low"
        src={spring ? '/site/spring.webp' : '/site/lake.webp'}
        alt=""
        width={spring ? 840 : 1080}
        height={spring ? 280 : 442}
      />
    </div>
  )
}
function Idea() {
  const thread = useRef<SVGSVGElement>(null)
  const word = useRef<HTMLSpanElement>(null)
  const title = useRef<HTMLElement>(null)
  useEffect(() => {
    const svg = thread.current!,
      first = word.current!,
      last = title.current!
    const curve = svg.querySelector('path')!,
      dot = svg.querySelector('circle')!
    // Measure both printed sheets after font loading and every time the
    // illustration resizes. Keep the underline below the tilted type.
    function draw() {
      const box = svg.getBoundingClientRect()
      if (!box.width) return
      const ratio = 500 / box.width
      const a = first.getBoundingClientRect(),
        b = last.getBoundingClientRect()
      const left = (a.left - box.left) * ratio + 1,
        right = (a.right - box.left) * ratio - 2
      const start = (a.bottom - box.top) * ratio + 1
      const end = start - (right - left) * Math.tan((4 * Math.PI) / 180)
      const x = (b.left - box.left) * ratio - 8,
        y = (b.top - box.top + b.height * 0.43) * ratio
      curve.setAttribute(
        'd',
        [
          'M',
          left,
          start,
          'Q',
          (left + right) / 2,
          (start + end) / 2 - 2,
          right,
          end,
          'C',
          right - 47,
          end + 15,
          79,
          202,
          107,
          261,
          'C',
          131,
          319,
          197,
          269,
          173,
          252,
          'C',
          145,
          229,
          118,
          301,
          x,
          y,
        ].join(' '),
      )
      dot.setAttribute('cx', String(x))
      dot.setAttribute('cy', String(y))
    }
    const size = new ResizeObserver(draw)
    for (const node of [svg, first, last]) size.observe(node)
    return () => size.disconnect()
  }, [])
  return (
    <>
      <Prints />
      <div className="story-page story-start">
        <b>Kyoto in spring</b>
        <p>
          Before sunrise, walk
          <br />
          the <span ref={word}>Philosopher’s Path.</span>
        </p>
      </div>
      <svg
        ref={thread}
        className="story-thread"
        viewBox="0 0 500 500"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
      >
        <path
          d="M65 189 Q130 181 200 179 C153 194 79 202 107 261 C131 319 197 269 173 252 C145 229 118 301 230 329"
          strokeWidth="1.55"
          pathLength="1"
        />
        <circle cx="230" cy="329" r="3" fill="currentColor" />
      </svg>
      <div className="story-page story-end">
        <div className="story-kicker">
          <Ink /> Linked draft
        </div>
        <b ref={title}>Philosopher’s Path</b>
        <p>
          A walk by the canal.
          <br />
          Pack the small camera.
        </p>
      </div>
    </>
  )
}
function MapPrint() {
  return (
    <>
      <Prints spring />
      <svg className="story-graph" viewBox="0 0 500 500">
        <g stroke="currentColor" strokeWidth="1" opacity=".39" fill="none">
          <path
            pathLength="1"
            d="M71 207 Q123 142 175 85 L326 61 L424 165 M255 232 L71 207 L115 352 Q177 417 281 408 L411 331 L424 165"
          />
          <path
            pathLength="1"
            d="M255 232 Q229 147 326 61 M255 232 Q303 308 281 408 M255 232 Q372 259 411 331 M175 85 L255 232"
          />
        </g>
        <path
          className="story-trace"
          pathLength="1"
          d="M115 352 Q157 241 255 232 Q359 207 424 165"
          strokeWidth="1.8"
          fill="none"
        />
        {[
          [71, 207],
          [175, 85],
          [326, 61],
          [281, 408],
          [411, 331],
        ].map(([x, y]) => (
          <circle key={x} cx={x} cy={y} r={5} fill="currentColor" />
        ))}
        <g className="story-trace" fill="var(--paper)">
          <circle cx="115" cy="352" r="27" />
          <circle cx="424" cy="165" r="27" />
          <circle cx="255" cy="232" r="40" />
        </g>
        <g textAnchor="middle" fill="currentColor">
          <text x="74" y="185">
            Film
          </text>
          <text x="175" y="64">
            Packing list
          </text>
          <text x="325" y="40">
            Books
          </text>
          <text x="281" y="437">
            Ideas
          </text>
          <text x="407" y="359">
            Journal
          </text>
          <text x="115" y="399">
            Morning pages
          </text>
          <text x="416" y="212">
            Travel photos
          </text>
          <text x="255" y="306" className="story-graph-title">
            Kyoto in spring
          </text>
        </g>
      </svg>
      <img
        className="story-dot story-kyoto"
        alt=""
        src="/site/spring.webp"
        width="70"
        height="70"
        loading="lazy"
      />
      <img
        className="story-dot story-pages"
        alt=""
        src="/site/lake.webp"
        width="45"
        height="45"
        loading="lazy"
      />
      <img
        className="story-dot story-photos"
        alt=""
        src="/site/moonrise.webp"
        width="45"
        height="45"
        loading="lazy"
      />
    </>
  )
}
function StudyPrint() {
  return (
    <>
      <Prints spring />
      <div className="story-page story-back" />
      <div className="story-page story-front">
        <div className="story-kicker">
          Kyoto in spring <span>01 / 06</span>
        </div>
        <b>
          Which path follows
          <br />
          the canal?
        </b>
        <div className="story-answer">The Philosopher’s Path</div>
      </div>
    </>
  )
}
function WritePrint() {
  return (
    <>
      <Prints spring />
      <div className="story-page story-write">
        <b>A slow morning</b>
        <p>
          /<i />
        </p>
        <div className="story-options">
          <div>
            <Heading2 />
            Heading 2
          </div>
          <div className="story-selected">
            <ListTodo />
            To-do list <Check />
          </div>
          <div>
            <Quote />
            Quote
          </div>
        </div>
      </div>
    </>
  )
}
function FilesPrint() {
  return (
    <>
      <Prints />
      <div className="story-page story-files">
        <div>
          <FolderOpen /> Personal
        </div>
        <div>
          <Folder /> Journal
        </div>
        <div>
          <FolderOpen /> Travel
        </div>
        <div className="story-selected">
          <FileText />
          Kyoto in spring.md <ArrowUpRight />
        </div>
        <div>
          <FileText />
          Packing list.md
        </div>
        <div>
          <FileText />
          Travel photos.md
        </div>
      </div>
    </>
  )
}
const drawings = [Idea, MapPrint, StudyPrint, WritePrint, FilesPrint]
export function Features() {
  const [active, pick] = useState(0)
  const Illustration = drawings[active]
  return (
    <section id="features" className="section features reveal" aria-labelledby="features-title">
      <h2 id="features-title">
        One note, <em>many paths.</em>
      </h2>
      <div
        className="story-index"
        role="group"
        aria-label="Explore features"
        onKeyDown={(e) => {
          const delta = ['ArrowLeft', 'ArrowUp'].includes(e.key)
            ? -1
            : ['ArrowRight', 'ArrowDown'].includes(e.key)
              ? 1
              : 0
          if (!delta) return
          e.preventDefault()
          const next = (active + delta + examples.length) % examples.length
          pick(next)
          e.currentTarget.querySelectorAll('button')[next].focus()
        }}
      >
        {examples.map(({ key, name, detail, short }, i) => (
          <div key={key} className="story-item" data-selected={active === i}>
            <button
              type="button"
              onClick={() => pick(i)}
              aria-pressed={i === active}
              aria-describedby={'explain-' + key}
            >
              <span className="story-name">{name}</span>
              <span className="story-short">{short}</span>
              <ChevronRight size={16} />
            </button>
            <div className="story-detail" id={'explain-' + key}>
              <div>
                <strong>{name}</strong>
                <p>{detail}</p>
              </div>
            </div>
          </div>
        ))}
      </div>
      <div className="story-plate" aria-hidden="true">
        <div key={active} className={'story-view story-for-' + examples[active].key}>
          <Illustration />
        </div>
      </div>
    </section>
  )
}
