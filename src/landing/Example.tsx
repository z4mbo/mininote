import { Corners } from '../workspace/Corners'
import { PrintedBlocks } from './PrintedBlocks'
import { BookmarkArt } from '../BookmarkArt'
import { tourArt } from './paintings'
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react'
import {
  ArrowUp,
  BookOpen,
  Bookmark,
  Copy,
  CornerDownLeft,
  Check,
  ChevronDown,
  ChevronRight,
  Cloud,
  FilePlus2,
  FileText,
  Folder,
  FolderPlus,
  GraduationCap,
  LayoutTemplate,
  Link2,
  Monitor,
  Pause,
  Play,
  Plus,
  Users,
  UserRoundPlus,
  X,
} from 'lucide-react'
import { starters } from '../core/starters'
import { coverUrl } from '../core/catalog'
import { Pond } from '../study/Pond'
import { Horizon } from '../study/Horizon'
import { starterNotes } from '../core/starter'
import { makeNote } from '../core/model'
import { Graph } from '../workspace/Graph'
import { IconButton, leaves } from '../ui'
import '../workspace/workspace.css'
import '../workspace/writing.css'
import '../workspace/compose.css'
import '../editor/editor.css'
import '../study/study.css'
import './tour.css'

const frames = [
  ['margin', 'Notes in the margin, tied to your words', 6400],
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
  // It comes round to the first scene, which answers what is written here.
  ['write', 'A quiet page for your thoughts', 3900],
] as const
const total = frames.reduce((n, f) => n + f[2], 0)
const keywords = ['Fushimi Inari', 'Philosopher’s Path', 'Hōnen-in']
const places = ['Catch the first train to ', 'Walk the ', 'Find a seat by the garden at ']
const sample = starterNotes()
const linked = sample.concat(
  keywords.map((t) => makeNote('Connections/' + t + '.md', 'From [[Kyoto in spring]]')),
)
const closing = 'Leave a little room in the day for getting lost.'
// A small stage has room for the notes nearest to the open one.
const few = linked.filter(
  (n) => n === linked[0] || /^(Connections\/|Travel\/Travel ph|Journal\/Evening)/.test(n.path),
)
const blank = () => {}
// The picture the poster has loaded. A new one would be blank for a moment.
const picture = document.querySelector('.tour-poster img, .tour-book .note-cover img')!
function hang(cover: HTMLElement | null) {
  cover?.append(picture)
}
type Scene = (typeof frames)[number][0]
const cues: Partial<Record<Scene, readonly number[]>> = {
  margin: [3500],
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

/** The leader from words on the page to what the assistant says about them. */
function Tracing({ from, to }: { from: string; to: string }) {
  const node = useRef<SVGSVGElement>(null)
  // Only a layout effect is cleaned up before the words it measures are gone.
  useLayoutEffect(() => {
    const el = node.current!
    const root = el.closest('.tour-book')!
    const page = root.querySelector('.work-area')!
    let frame = 0
    function measure() {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        // Nothing is tied to a sheet that still slides.
        const moving = page.getAnimations().some((a) => a.playState === 'running')
        el.style.visibility = moving ? 'hidden' : ''
        if (moving) return
        const origin = el.getBoundingClientRect()
        const words = root.querySelector(from)!
        const source = [...words.getClientRects()].at(-1)!
        const end = root.querySelector(to)!
        const target = end.getBoundingClientRect()
        const remark = end.closest('article')?.getBoundingClientRect()
        const sheet = page.getBoundingClientRect()
        // It sets out where the line of text ends, never through the words.
        const line = document.createRange()
        line.selectNodeContents(words.closest('p, .tour-list > div')!)
        const text = [...line.getClientRects()]
        const ends = text.filter((r) => r.top < source.bottom && r.bottom > source.top)
        const x = Math.round(Math.max(...ends.map((r) => r.right)) - origin.left) + 5
        const y = Math.round(source.bottom - origin.top) - 5
        const y2 = Math.round(target.top + target.height / 2 - origin.top)
        let d: string
        if (target.left < sheet.right) {
          // On a phone the margin is below, and the line runs down beside the text.
          const x2 = Math.round(target.right - origin.left) + 7
          const edge = Math.round(origin.width) - 11
          d = `M${x} ${y}H${edge - 9}Q${edge} ${y} ${edge} ${y + 9}V${y2 - 9}Q${edge} ${y2} ${edge - 9} ${y2}H${x2}`
        } else {
          const x2 = Math.round((remark?.left ?? target.left - 8) - origin.left)
          // It only rises once it is clear of the longer lines above.
          const edge = Math.max(...text.map((r) => r.right)) - origin.left + 6
          const bend = Math.round(Math.max(x, Math.min(Math.max(x2 - 116, edge), x2 - 40)))
          const middle = (bend + x2) / 2
          d = `M${x} ${y}H${bend}C${middle} ${y} ${middle} ${y2} ${x2} ${y2}`
        }
        el.querySelector('path')!.setAttribute('d', d)
        el.querySelector('circle')!.setAttribute('cx', String(x))
        el.querySelector('circle')!.setAttribute('cy', String(y))
      })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(root)
    root.addEventListener('animationend', measure)
    root.addEventListener('transitionend', measure)
    return () => {
      leaves(el as Element as HTMLElement)()
      cancelAnimationFrame(frame)
      observer.disconnect()
      root.removeEventListener('animationend', measure)
      root.removeEventListener('transitionend', measure)
    }
  }, [from, to])
  return (
    <svg ref={node} className="demo-thread">
      <path stroke="currentColor" fill="none" pathLength={1} strokeDasharray={1} />
      <circle fill="currentColor" r={2} />
    </svg>
  )
}

function SharedPage({ typing }: { typing: boolean }) {
  return (
    <div className="tour-shared" ref={leaves}>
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
          <span data-typewriter={typing ? 'Meet at the tea house at ten.' : undefined}></span>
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
  )
}
function Heading({ children }: { children: ReactNode }) {
  return (
    <div className="dialog-heading">
      <h2>{children}</h2>
      <IconButton icon={X} label="Close" />
    </div>
  )
}
function Passage() {
  return (
    <div className="dialog tour-sheet tour-passage">
      <Heading>Save a passage</Heading>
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
function Remarks({ near }: { near: number }) {
  return (
    <>
      <div className="tour-remarks">
        {[
          [
            'Also in Evening walk',
            <>
              Bring the <mark>pocket notebook</mark> from Travel photography.
            </>,
            ['Open', 'Link these notes'],
          ],
          ['First of 2 open tasks', 'Walk the Philosopher’s Path', ['Show on the page']],
          ['A line to follow', closing, ['Ask how to continue']],
        ].map(([label, text, actions], i) => (
          <article
            key={i}
            className={i === near ? 'near' : ''}
            style={{ '--i': i } as CSSProperties}
          >
            <h4>
              <span>{label}</span>
            </h4>
            <p>{text}</p>
            {(actions as string[]).map((name) => (
              <small key={name}>{name}</small>
            ))}
          </article>
        ))}
      </div>
      <div className="tour-ask">
        Ask, or type / for commands…
        <span>
          <ArrowUp size={16} />
        </span>
      </div>
    </>
  )
}
function Connections() {
  return (
    <>
      <h3>Find connections</h3>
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
        Create and link 3 notes
      </span>
    </>
  )
}
// What lies under the sheet. It stays for the scene after, until the sheet covers it.
const sides: Partial<Record<Scene, 'margin' | 'edit' | 'scan'>> = {
  margin: 'margin',
  blocks: 'margin',
  edit: 'edit',
  scan: 'scan',
  graph: 'scan',
}
function Page({ scene, cue, paused }: { scene: Scene; cue: number; paused: boolean }) {
  const margin = scene === 'margin'
  const ai = margin || scene === 'scan' || scene === 'graph' || (scene === 'edit' && cue !== 2)
  const side = sides[scene]
  // The quiz waits under the New note dialog.
  const quiz = scene === 'quiz' || scene === 'template'
  const view =
    scene === 'graph' ? (
      <Graph
        current={linked[0]}
        notes={innerWidth < 900 ? few : linked}
        open={blank}
        close={blank}
      />
    ) : scene === 'study' ? (
      <PondScene paused={paused} />
    ) : quiz || scene === 'card' ? (
      <Cards quiz={quiz} />
    ) : null
  return (
    <div className={'tour-book' + (ai ? ' tour-ai' : '') + (view ? ' tour-covered' : '')}>
      <div className="work-area">
        <div className="document-scroll">
          {scene === 'passage' && cue === 1 ? (
            <SavedPage />
          ) : (
            <>
              <div className="note-cover wash-cover kyoto" ref={hang} />
              <div className="paper has-cover">
                <div className="note-title">Kyoto in spring</div>
                <div className="prose">
                  <div className="tour-opening">
                    <p>
                      The city is quietest just before sunrise. The streets{' '}
                      {scene !== 'edit' ? (
                        'are'
                      ) : cue === 2 ? (
                        <ins>are</ins>
                      ) : (
                        <span className="tour-original">is</span>
                      )}{' '}
                      still empty. Start along the canal with a{' '}
                      <span className="tour-cited">pocket notebook</span>.
                    </p>
                  </div>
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
                            <span className={i === 1 ? 'tour-cited' : ''}>
                              {place}
                              <mark>{keywords[i]}</mark>
                            </span>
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
                  ) : margin || scene === 'write' ? (
                    // Its own element in each scene, so none keeps what was typed in another.
                    <p className="tour-writing" key={scene}>
                      {margin ? (
                        <span className="tour-cited">{closing}</span>
                      ) : (
                        <>
                          <span data-typewriter={closing} />
                          <b className="tour-caret" />
                        </>
                      )}
                    </p>
                  ) : null}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
      {side && (
        <div className={'tour-companion tour-' + side} key={side}>
          <strong>Assistant</strong>
          {side === 'margin' ? (
            <Remarks near={margin ? cue : 1} />
          ) : side === 'edit' ? (
            <Corrections selected={cue > 0} />
          ) : (
            <Connections />
          )}
        </div>
      )}
      {view && (
        <div className="tour-view" key={quiz ? 'quiz' : scene} ref={leaves}>
          {view}
        </div>
      )}
      <Corners ai={ai} back={view ? blank : undefined} />
      {scene === 'scan' && (
        <Tracing from=".tour-list > :last-child mark" to="div.tour-choice:last-of-type" />
      )}
      {margin && (
        <Tracing
          key={cue}
          from={cue ? '.tour-list > :nth-child(2) .tour-cited' : 'p .tour-cited'}
          to=".tour-remarks .near h4 > span"
        />
      )}
    </div>
  )
}

const greeting = 'How do you say “good\u00a0morning” politely?'
function PondScene({ paused }: { paused: boolean }) {
  return (
    <div className="tour-pond">
      <div className="study-intro">
        <Pond paused={paused} />
        <div className="study-today">
          <time>Saturday, April 4</time>
          <h2>Study</h2>
          <span className="button primary study-go">Review 5 cards</span>
        </div>
      </div>
      {['Japanese phrases', 'Kyoto in spring · Quiz'].map((name, i) => (
        <div className="deck-row" key={name}>
          <div className="deck-start">
            <span className={'deck-print ' + (i ? 'sheet' : 'stack')}>
              <span>
                <img src={i ? '/site/spring.webp' : coverUrl('summit', true)} alt="" />
              </span>
            </span>
            <span className="deck-name">
              <strong>{name}</strong>
              <small>{i ? '3 questions' : '5 cards, 5 due'}</small>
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
          <span>{quiz ? '1 / 3' : '1 / 5'}</span>
        </div>
        <div className="progress-track">
          {(quiz ? [0, 1, 2] : [0, 1, 2, 3, 4]).map((i) => (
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
              {[
                ['Again', '1 min'],
                ['Hard', '1 day'],
                ['Good', '2 days'],
                ['Easy', '4 days'],
              ].map(([grade, delay]) => (
                <span key={grade}>
                  {grade}
                  <small>{delay}</small>
                </span>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

function Devices() {
  return (
    <div className="dialog tour-sheet">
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
    </div>
  )
}

/** The New note dialog of the app, in its own styles. */
function Compose() {
  return (
    <div className="dialog compose">
      <div className="dialog-inside">
        <Heading>New note</Heading>
        <div className="form">
          <div className="compose-name">
            <div className="tour-name">
              <span data-typewriter="A day in Nara" />
              <b className="tour-caret" />
            </div>
            <span className="format-select">
              .md
              <ChevronDown size={11} />
            </span>
          </div>
          {(
            [
              [Folder, 'Save to', 'Travel (default)', FolderPlus, 'New folder'],
              [LayoutTemplate, 'Template', 'City guide', Plus, 'Create template'],
            ] as const
          ).map(([Icon, label, value, More, more]) => (
            <div className="compose-line" key={label}>
              <label>
                <Icon size={16} />
                {label}
              </label>
              <select>
                <option>{value}</option>
              </select>
              <ChevronDown size={13} />
              <IconButton icon={More} label={more} />
            </div>
          ))}
          <div className="pattern-strip">
            {starters.map((item) => (
              <button key={item.slug}>
                <img alt="" src={coverUrl(item.art, true)} />
                <span>{item.short}</span>
              </button>
            ))}
          </div>
          <div className="form-end">
            <span className="button quiet">
              <FilePlus2 />
              Templates
            </span>
            <span className="button primary">Create note</span>
          </div>
        </div>
      </div>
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
        // Never the field of the scene before, which may still be on the page.
        const field = host.current?.querySelector<HTMLElement>(
          `[data-scene="${name}"] [data-typewriter]:not(.leaving *)`,
        )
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
        // Out of view a scene waits where it is. At rest it finishes what it began.
        className={'demo-border' + (paused ? ' tour-resting' : visible ? '' : ' tour-waiting')}
      >
        <div className={'workspace demo frame-' + scene} data-scene={scene} data-cue={cue}>
          <Page scene={scene} cue={cue} paused={!visible || paused} />
          {(scene === 'together' || scene === 'sync') && (
            <SharedPage typing={scene === 'together'} />
          )}
          {(scene === 'template' || scene === 'sync' || (scene === 'passage' && cue === 0)) && (
            <div className="tour-veil" key={scene} ref={leaves}>
              {scene === 'template' ? <Compose /> : scene === 'sync' ? <Devices /> : <Passage />}
            </div>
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
        <a href="/app">Open Mininote</a>
      </div>
    </>
  )
}
