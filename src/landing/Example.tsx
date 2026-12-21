import { ToolDock } from '../workspace/ToolDock'
import { tourArt } from './paintings'
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronRight,
  Cloud,
  FileText,
  Folder,
  GraduationCap,
  Heading2,
  LayoutTemplate,
  Link2,
  ListTodo,
  Monitor,
  Pause,
  Play,
  Users,
  UserRoundPlus,
  Type,
  X,
} from 'lucide-react'
import { thread } from '../core/thread'
import { starters } from '../core/starters'
import { coverUrl } from '../core/catalog'
import { Pond } from '../study/Pond'
import { Horizon } from '../study/Horizon'
import { Ink } from '../ai/Ink'
import { starterNotes } from '../core/starter'
import { makeNote } from '../core/model'
import { Graph } from '../workspace/Graph'
import '../workspace/workspace.css'
import '../workspace/writing.css'
import '../editor/editor.css'
import '../study/study.css'
import './tour.css'

const frames = [
  ['write', 'A quiet page for your thoughts', 3900],
  ['blocks', 'Type / to add a block', 2800],
  ['links', 'Connect pages with [[links]]', 3000],
  ['edit', 'Review an AI edit', 3000],
  ['scan', 'Turn ideas into linked notes', 4000],
  ['graph', 'Follow the connections in Graph', 4200],
  ['study', 'Come back for a daily review', 3050],
  ['card', 'Make flashcards from your notes', 3600],
  ['quiz', 'Check what you remember', 3820],
  ['template', 'Start again with your own template', 3000],
  ['together', 'Write together in a shared workspace', 4200],
  ['sync', 'Take your files to another device', 3600],
] as const
const total = frames.reduce((n, f) => n + f[2], 0)
const keywords = ['Fushimi Inari', 'Philosopher’s Path', 'Hōnen-in']
const places = ['Catch the first train to ', 'Walk the ', 'Find a seat by the garden at ']
const sample = starterNotes()
const linked = sample.concat(
  keywords.map((t) => makeNote('Connections/' + t + '.md', 'From [[Kyoto in spring]]')),
)
const blank = () => {}
type Scene = (typeof frames)[number][0]

function Tracing() {
  const node = useRef<SVGSVGElement>(null)
  useEffect(() => {
    const el = node.current!
    const root = el.closest('.tour-book')!
    let frame = 0
    function measure() {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const origin = el.getBoundingClientRect()
        const source = root.querySelectorAll('mark')[2].getBoundingClientRect()
        const target = root.querySelectorAll('.tour-choice')[2].getBoundingClientRect()
        const x = source.right - origin.left + 1,
          y = source.bottom - origin.top + 3
        const x2 = target.left - origin.left - 8,
          y2 = target.top + target.height / 2 - origin.top
        el.querySelector('path')!.setAttribute('d', thread(x, y, x2, y2, x2 - 14))
      })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(root)
    root.addEventListener('animationend', measure)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      root.removeEventListener('animationend', measure)
    }
  }, [])
  return (
    <svg ref={node} className="demo-thread">
      <path stroke="currentColor" fill="none" pathLength={1} strokeDasharray={1} />
    </svg>
  )
}

function SharedPage() {
  return (
    <div className="tour-shared">
      <div className="tour-room">
        <Users size={16} />
        Spring trip <ChevronDown size={14} />
        <span>
          Kyoto in spring <ChevronDown size={14} />
        </span>
        <div>
          <i>A</i>
          <i>M</i>
        </div>
        <UserRoundPlus size={16} /> Invite
      </div>
      <div className="tour-shared-page">
        <strong>Kyoto in spring</strong>
        <p>Let’s leave a little room in the day for getting lost.</p>
        <h3>A slow morning</h3>
        <p>Catch the first train to Fushimi Inari.</p>
        <p>
          Walk the{' '}
          <span className="tour-selection">
            Philosopher’s Path<b>Alex</b>
          </span>
        </p>
        <p>
          <span data-typewriter="Meet at the tea house at ten."></span>
          <span className="tour-cursor">
            <b>Mina</b>
          </span>
        </p>
      </div>
    </div>
  )
}

function Page({ scene }: { scene: Scene }) {
  const ai = scene === 'scan' || scene === 'edit'
  return (
    <div className={'tour-book ' + (ai ? 'tour-ai' : '')}>
      <div className="work-area">
        <div className="document-scroll">
          <div className="note-cover wash-cover kyoto">
            <img {...tourArt} alt="" />
          </div>
          <div className="paper has-cover">
            <div className="note-title">Kyoto in spring</div>
            <div className="prose">
              <p>
                The city is quietest just before sunrise.{' '}
                {scene === 'edit' ? (
                  <>
                    The streets <del>is</del> <ins>are</ins> still empty.
                  </>
                ) : (
                  <>
                    Start along the canal, when the only sound is water moving beneath the bridges.
                  </>
                )}
              </p>
              <h2>A slow morning</h2>
              {scene === 'blocks' ? (
                <div className="tour-slash">
                  / <b className="tour-caret" />
                  <div className="mini-commands">
                    <div>
                      <Type />
                      Text
                    </div>
                    <div>
                      <Heading2 />
                      Heading 2
                    </div>
                    <div className="chosen">
                      <ListTodo />
                      To-do list <Check />
                    </div>
                  </div>
                </div>
              ) : (
                <div className="tour-list">
                  {places.map((place, i) => (
                    <div key={i} className={i === 0 ? 'tour-done' : ''}>
                      <span>{i === 0 && <Check size={11} />}</span>
                      <div>
                        {place}
                        <mark>{keywords[i]}</mark>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {scene === 'links' ? (
                <div className="tour-link">
                  Bring the film camera from my{' '}
                  <span>
                    [[Pack
                    <b className="tour-caret" />
                  </span>
                  <div className="tour-suggest">
                    <FileText size={15} />
                    Packing list <span>Travel</span>
                  </div>
                </div>
              ) : scene === 'write' ? (
                <p className="tour-writing">
                  <span data-typewriter="Leave a little room in the day for getting lost.">
                    Leave a little room in the day for getting lost.
                  </span>
                  <b className="tour-caret" />
                </p>
              ) : null}
            </div>
          </div>
        </div>
        <ToolDock ai={ai} />
      </div>
      {ai && (
        <div className="tour-companion" key={scene}>
          <div>
            <Ink busy />
            Mininote AI
            <X size={15} />
          </div>
          {scene === 'edit' ? (
            <>
              <h3>Suggested edits</h3>
              <p>
                The city is quietest just before sunrise. The streets <del>is</del> <ins>are</ins>{' '}
                still empty.
              </p>
              <span className="button primary">
                <Check />
                Apply changes
              </span>
            </>
          ) : (
            <>
              <h3>Connect ideas</h3>
              <p>Three places worth a page of their own.</p>
              <div className="tour-save">
                Save to{' '}
                <span>
                  Connections <ChevronDown size={13} />
                </span>
              </div>
              {keywords.map((k, i) => (
                <div key={k} className="tour-choice" style={{ '--i': i } as CSSProperties}>
                  <Check size={16} />
                  <span>
                    {k}
                    <small>Create note</small>
                  </span>
                  <ChevronRight size={14} />
                </div>
              ))}
              <span className="button primary">
                <Link2 />
                Link 3 notes
              </span>
            </>
          )}
        </div>
      )}
      {scene === 'scan' && <Tracing />}
    </div>
  )
}

const greeting = 'How do you say “good morning” politely?'
function PondScene({ paused }: { paused: boolean }) {
  return (
    <div className="tour-pond">
      <div className="study-intro">
        <Pond paused={paused} />
        <div className="study-today">
          <time>Saturday, April 4</time>
          <h2>Study</h2>
          <span className="button primary study-go">
            Review 5 cards <ArrowRight />
          </span>
        </div>
      </div>
      {['Japanese phrases', 'Kyoto in spring'].map((name, i) => (
        <div className="deck-row" key={name}>
          <div className="deck-start">
            <span className={'deck-print ' + (i ? 'sheet' : 'stack')}>
              <span>
                <img src={i ? '/site/spring.webp' : coverUrl('satta', true)} alt="" />
              </span>
            </span>
            <span className="deck-name">
              <strong>{name}</strong>
              <small>{i ? '5 questions' : '5 cards · 5 due today'}</small>
            </span>
            <ChevronRight className="deck-chevron" size={16} />
          </div>
        </div>
      ))}
    </div>
  )
}

function Cards({ quiz }: { quiz: boolean }) {
  return (
    <div className="tour-study">
      <strong>
        <GraduationCap size={17} /> {quiz ? 'Kyoto in spring · Quiz' : 'Japanese phrases'}
      </strong>
      <div className="practice">
        <div className="practice-label">
          <span>{quiz ? 'Quiz' : 'Flashcards'}</span>
          <span>1 / 5</span>
        </div>
        <div className="progress-track">
          {[0, 1, 2, 3, 4].map((i) => (
            <i key={i} className={i === 0 ? 'complete' : ''} />
          ))}
        </div>
        {quiz ? (
          <div className="quiz-step">
            <h2>When do we want to start walking?</h2>
            {['At noon', 'After dinner', 'Just before sunrise', 'Late afternoon'].map((q, i) => (
              <div key={i} className={'choice ' + (i === 2 ? 'tour-right' : '')}>
                <span>{String.fromCharCode(i + 65)}</span>
                {q}
                {i === 2 && <Check size={17} />}
              </div>
            ))}
            <p>Correct. The canal is quietest just before sunrise.</p>
          </div>
        ) : (
          <div className="practice-step">
            <div className="card-stack">
              <div className="study-card">
                <span className="card-face">
                  <Horizon question={greeting} />
                  <small>Question</small>
                  <span>{greeting}</span>
                </span>
                <span className="card-face card-back">
                  <Horizon question={greeting} />
                  <small>Answer</small>
                  <span className="pronunciation">
                    <span lang="ja">おはようございます</span>
                    <em>Ohayō gozaimasu</em>
                  </span>
                </span>
              </div>
            </div>
            <div className="tour-grades">
              {['Again', 'Hard', 'Good', 'Easy'].map((t) => (
                <span key={t}>{t}</span>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

function Sheet({ sync }: { sync: boolean }) {
  return (
    <div className="tour-sheet">
      {sync ? (
        <>
          <div className="tour-devices">
            <Monitor />
            <span />
            <Cloud />
            <span />
            <Monitor />
          </div>
          <h3>Personal</h3>
          <p>Vault on your server</p>
          {['Windows', 'macOS', 'Linux'].map((system, i) => (
            <div key={i} className="tour-device" style={{ '--i': i } as CSSProperties}>
              <Monitor size={17} />
              {system}
              <span>
                <Check size={14} />
                Synced
              </span>
            </div>
          ))}
        </>
      ) : (
        <>
          <h3>New note</h3>
          <div className="tour-filename">
            <span data-typewriter="A day in Nara">A day in Nara</span>
            <b className="tour-caret" />
            <small>.md</small>
          </div>
          <div className="tour-field">
            <Folder size={16} />
            Save to <span>Travel</span>
            <ChevronDown size={14} />
          </div>
          <div className="tour-field">
            <LayoutTemplate size={16} />
            Template <span>City guide</span>
            <ChevronDown size={14} />
          </div>
          <div className="tour-samples">
            {starters.map((item) => (
              <img alt="" key={item.slug} src={coverUrl(item.art, true)} />
            ))}
          </div>
          <span className="button primary">
            Create note <ArrowRight />
          </span>
        </>
      )}
    </div>
  )
}

export default function Example() {
  const [index, display] = useState(0)
  const [paused, pause] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [visible, show] = useState(false)
  const host = useRef<HTMLDivElement>(null)
  const line = useRef<HTMLDivElement>(null)
  const elapsed = useRef(0)
  const frame = frames[index]
  const scene = frame[0]
  useEffect(() => {
    const mq = matchMedia('(prefers-reduced-motion: reduce)')
    function change() {
      pause(mq.matches)
    }
    const io = new IntersectionObserver(([entry]) => show(entry.intersectionRatio > 0.31), {
      threshold: [0, 0.31, 0.32],
    })
    io.observe(host.current!)
    mq.addEventListener('change', change)
    return () => {
      io.disconnect()
      mq.removeEventListener('change', change)
    }
  }, [])
  useEffect(() => {
    if (paused || !visible) return
    let token = 0,
      previous = performance.now(),
      lastDraw = 0
    function play(time: number) {
      const dt = document.hidden ? 0 : Math.min(100, time - previous)
      previous = time
      elapsed.current = (elapsed.current + dt) % total
      if (time - lastDraw > 32) {
        lastDraw = time
        let now = elapsed.current
        let i = 0
        while (now >= frames[i][2]) {
          now -= frames[i][2]
          i++
        }
        display(i)
        if (line.current) line.current.style.transform = 'scaleX(' + elapsed.current / total + ')'
        const field = host.current?.querySelector<HTMLElement>('[data-typewriter]')
        const text = field?.dataset.typewriter
        if (field && text) {
          const n = Math.max(
            0,
            Math.floor(
              (now - (frames[i][0] === 'together' ? 640 : 270)) /
                (frames[i][0] === 'together' ? 83 : text.length > 22 ? 51 : 112),
            ),
          )
          const printed = text.slice(0, n)
          if (field.textContent !== printed) field.textContent = printed
        }
      }
      token = requestAnimationFrame(play)
    }
    token = requestAnimationFrame(play)
    return () => cancelAnimationFrame(token)
  }, [paused, visible])
  return (
    <>
      <div
        ref={host}
        inert
        aria-hidden="true"
        className={'demo-border ' + (paused || !visible ? 'tour-paused' : '')}
      >
        <div className={'workspace demo frame-' + scene} data-scene={scene}>
          {scene === 'graph' ? (
            <Graph current={linked[0]} notes={linked} open={blank} close={blank} />
          ) : scene === 'study' ? (
            <PondScene paused={!visible || paused} />
          ) : scene === 'together' ? (
            <SharedPage />
          ) : scene === 'card' || scene === 'quiz' ? (
            <Cards quiz={scene === 'quiz'} key={scene} />
          ) : (
            <>
              <Page scene={scene} />
              {(scene === 'template' || scene === 'sync') && (
                <Sheet key={scene} sync={scene === 'sync'} />
              )}
            </>
          )}
        </div>
      </div>
      <div className="tour-caption">
        <button
          onClick={() => pause(!paused)}
          aria-label={paused ? 'Play product tour' : 'Pause product tour'}
        >
          {paused ? <Play size={14} /> : <Pause size={14} />}
        </button>
        <div className="tour-time">
          <div ref={line} />
        </div>
        <span key={scene}>{frame[1]}</span>
        <a href="/app">
          Open Mininote <ArrowUpRight size={14} />
        </a>
      </div>
    </>
  )
}
