import { ToolDock } from '../workspace/ToolDock'
import { PrintedBlocks } from './PrintedBlocks'
import { BookmarkArt } from '../BookmarkArt'
import { tourArt } from './paintings'
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Bookmark,
  Copy,
  CornerDownLeft,
  Check,
  ChevronDown,
  ChevronRight,
  Cloud,
  FileText,
  Folder,
  GraduationCap,
  LayoutTemplate,
  Link2,
  Monitor,
  Pause,
  Play,
  Users,
  UserRoundPlus,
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
  ['blocks', 'Type / to build a checklist', 3650],
  ['links', 'Connect pages with [[links]]', 3100],
  ['passage', 'Save a passage with its source', 4770],
  ['edit', 'Review an AI correction', 3800],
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
const cues: Partial<Record<Scene, readonly number[]>> = {
  blocks: [740, 2360],
  links: [2020],
  passage: [2650],
  edit: [790, 2570],
}
function cueAt(scene: Scene, elapsed: number) {
  let index = 0
  for (const at of cues[scene] ?? []) {
    if (elapsed < at) break
    index++
  }
  return index
}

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

function SavedPage() {
  return (
    <div className="tour-book">
      <div className="work-area">
        <div className="document-scroll">
          <div className="paper tour-saved">
            <div className="note-title">Before Kyoto wakes</div>
            <div className="prose">
              <blockquote>
                <p>The city is quietest just before sunrise.</p>
              </blockquote>
              <p>
                — <span>Kyoto in spring</span>
              </p>
              <p>Walk the canal at first light.</p>
            </div>
          </div>
        </div>
        <ToolDock ai={false} />
      </div>
    </div>
  )
}
function Passage() {
  return (
    <div className="tour-sheet tour-passage">
      <h3>
        Save a passage <X size={15} />
      </h3>
      <div className="tour-excerpt">
        <BookmarkArt>
          <img {...tourArt} alt="" />
        </BookmarkArt>
        <span>
          <Link2 size={14} /> Kyoto in spring
        </span>
        <blockquote>The city is quietest just before sunrise.</blockquote>
        <div>
          <span data-typewriter="Walk the canal at first light." />
          <b className="tour-caret" />
        </div>
      </div>
      <div className="tour-field">
        <small>Title</small> Before Kyoto wakes
      </div>
      <div className="tour-field">
        <Folder size={15} /> Travel <ChevronDown size={13} />
        <span className="button primary">
          <Bookmark /> Save passage
        </span>
      </div>
    </div>
  )
}
function Corrections({ selected }: { selected: boolean }) {
  return (
    <>
      <h3>Suggested edits</h3>
      <div className="tour-count">
        {selected ? 1 : 0} of 1 selected <span>{selected ? 'Clear all' : 'Select all'}</span>{' '}
        <BookOpen size={13} /> Preview
      </div>
      <div className={'tour-correction' + (selected ? ' accepted' : '')}>
        <span>{selected && <Check size={12} />}</span>
        <div>
          The streets <del>is</del> <ins>are</ins> still empty.
        </div>
      </div>
      <div className="tour-rewrite">
        <span>Edit draft</span> <Copy size={13} /> Copy
      </div>
      <span className="button primary">
        <Check /> Apply changes
      </span>
    </>
  )
}
function Page({ scene, cue }: { scene: Scene; cue: number }) {
  const ai = scene === 'scan' || (scene === 'edit' && cue !== 2)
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
                    The streets{' '}
                    {cue === 2 ? <ins>are</ins> : <span className="tour-original">is</span>} still
                    empty.
                  </>
                ) : (
                  <>
                    Start along the canal, when the only sound is water moving beneath the bridges.
                  </>
                )}
              </p>
              <h2>A slow morning</h2>
              {scene === 'blocks' && cue !== 2 ? (
                <div className="tour-slash">
                  / <b className="tour-caret" />
                  <PrintedBlocks check={cue === 1} />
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
                  Check the{' '}
                  {cue === 1 ? (
                    <span className="tour-resolved">Packing list</span>
                  ) : (
                    <>
                      <span>
                        <span data-typewriter="[[Pack" />
                        <b className="tour-caret" />
                      </span>
                      <div className="tour-suggest">
                        <small>Link to a note</small>
                        <div>
                          <span>
                            <FileText size={15} />
                          </span>
                          <div>
                            Packing list <small>Travel</small>
                          </div>
                          <CornerDownLeft size={13} />
                        </div>
                      </div>
                    </>
                  )}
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
            <Corrections selected={cue === 1} />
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
  const [{ index, cue }, display] = useState({ index: 0, cue: 0 })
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
      lastDraw = 0,
      lastIndex = -1,
      lastCue = -1
    function play(time: number) {
      const dt = document.hidden ? 0 : Math.max(0, Math.min(100, time - previous))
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
        const name = frames[i][0]
        const part = cueAt(name, now)
        if (i !== lastIndex || lastCue !== part) {
          lastIndex = i
          lastCue = part
          display({ index: i, cue: part })
        }
        if (line.current) line.current.style.transform = 'scaleX(' + elapsed.current / total + ')'
        const field = host.current?.querySelector<HTMLElement>('[data-typewriter]')
        const text = field?.dataset.typewriter
        if (field && text) {
          const n = Math.max(
            0,
            Math.floor(
              (now - (name === 'together' ? 640 : 270)) /
                (name === 'together' ? 83 : text.length > 22 ? 51 : 112),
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
        <div className={'workspace demo frame-' + scene} data-scene={scene} data-cue={cue}>
          {scene === 'graph' ? (
            <Graph current={linked[0]} notes={linked} open={blank} close={blank} />
          ) : scene === 'study' ? (
            <PondScene paused={!visible || paused} />
          ) : scene === 'passage' && cue === 1 ? (
            <SavedPage />
          ) : scene === 'together' ? (
            <SharedPage />
          ) : scene === 'card' || scene === 'quiz' ? (
            <Cards quiz={scene === 'quiz'} key={scene} />
          ) : (
            <>
              <Page scene={scene} cue={cue} />
              {scene === 'passage' && <Passage />}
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
