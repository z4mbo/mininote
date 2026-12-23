import { PrintedBlocks } from './PrintedBlocks'
import { BookmarkArt } from '../BookmarkArt'
import { tourArt } from './paintings'
import { keywords, lines, type Scene } from './tour'
import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react'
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
  FileText,
  Folder,
  FolderPlus,
  GraduationCap,
  LayoutTemplate,
  Link2,
  Monitor,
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
import '../workspace/compose.css'
import '../study/study.css'
import './tour-scenes.css'

// Everything after the first page of the tour. It loads once someone plays it.
const sample = starterNotes()
const linked = sample.concat(
  keywords.map((t) => makeNote('Connections/' + t + '.md', 'From [[Kyoto in spring]]')),
)
// A small stage has room for the notes nearest to the open one.
const few = linked.filter(
  (n) => n === linked[0] || /^(Connections\/|Travel\/Travel ph|Journal\/Evening)/.test(n.path),
)
const blank = () => {}

/** The leader from words on the page to what the assistant says about them. */
export function Tracing({ from, to }: { from: string; to: string }) {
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
        // On a phone the remark lies on the page itself, and no line is drawn to it.
        if (getComputedStyle(el).display === 'none') return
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
        // It sets out where the line of text ends, never through the words.
        const line = document.createRange()
        line.selectNodeContents(words.closest('p, .tour-list > div')!)
        const text = [...line.getClientRects()]
        const ends = text.filter((r) => r.top < source.bottom && r.bottom > source.top)
        const x = Math.round(Math.max(...ends.map((r) => r.right)) - origin.left) + 5
        const y = Math.round(source.bottom - origin.top) - 5
        const y2 = Math.round(target.top + target.height / 2 - origin.top)
        const x2 = Math.round((remark?.left ?? target.left - 8) - origin.left)
        // It only rises once it is clear of the longer lines above.
        const edge = Math.max(...text.map((r) => r.right)) - origin.left + 6
        const bend = Math.round(Math.max(x, Math.min(Math.max(x2 - 116, edge), x2 - 40)))
        const middle = (bend + x2) / 2
        const d = `M${x} ${y}H${bend}C${middle} ${y} ${middle} ${y2} ${x2} ${y2}`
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
          {/* Under the next scene the line is complete, however far it was typed. */}
          <span key={String(typing)} data-typewriter={typing ? lines.together : undefined}>
            {lines.together}
          </span>
          <span className="tour-cursor">
            <b>Mina</b>
          </span>
        </p>
      </div>
    </div>
  )
}

export function SavedPage() {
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
          <span data-typewriter={lines.passage} />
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
          ['A line to follow', lines.write, ['Ask how to continue']],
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
export function BlockMenu() {
  return (
    <div className="tour-slash">
      / <b className="tour-caret" />
      <PrintedBlocks />
    </div>
  )
}
export function LinkLine({ done }: { done: boolean }) {
  return (
    <div className="tour-link">
      Check the{' '}
      {done ? (
        <span className="tour-resolved">Packing list</span>
      ) : (
        <>
          <span>
            <span data-typewriter={lines.links} />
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
export function Companion({ scene, cue }: { scene: Scene; cue: number }) {
  const side = sides[scene]
  if (!side) return null
  return (
    <div className={'tour-companion tour-' + side} key={side}>
      <strong>Assistant</strong>
      {side === 'margin' ? (
        <Remarks near={scene === 'margin' ? cue : 1} />
      ) : side === 'edit' ? (
        <Corrections selected={cue > 0} />
      ) : (
        <Connections />
      )}
    </div>
  )
}
/** A sheet of its own, laid over the page. */
export function View({ scene, paused }: { scene: Scene; paused: boolean }) {
  // The quiz waits under the New note dialog.
  const quiz = scene === 'quiz' || scene === 'template'
  return (
    <div className="tour-view" key={quiz ? 'quiz' : scene} ref={leaves}>
      {scene === 'graph' ? (
        <Graph
          current={linked[0]}
          notes={innerWidth < 900 ? few : linked}
          open={blank}
          close={blank}
        />
      ) : scene === 'study' ? (
        <PondScene paused={paused} />
      ) : (
        <Cards quiz={quiz} />
      )}
    </div>
  )
}
/** The shared page and the dialogs, which lie over all of it. */
export function Over({ scene, cue }: { scene: Scene; cue: number }) {
  return (
    <>
      {(scene === 'together' || scene === 'sync') && <SharedPage typing={scene === 'together'} />}
      {(scene === 'template' || scene === 'sync' || (scene === 'passage' && cue === 0)) && (
        <div className="tour-veil" key={scene} ref={leaves}>
          {scene === 'template' ? <Compose /> : scene === 'sync' ? <Devices /> : <Passage />}
        </div>
      )}
    </>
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
    <div className="dialog compose compose-note">
      <div className="dialog-inside">
        <Heading>New note</Heading>
        <div className="form">
          <div className="compose-name">
            <div className="tour-name">
              <span data-typewriter={lines.template} />
              <b className="tour-caret" />
            </div>
            <span className="format-select">
              .md
              <ChevronDown size={11} />
            </span>
          </div>
          {(
            [
              [Folder, 'Save to', 'Travel', FolderPlus, 'New folder', ''],
              [LayoutTemplate, 'Template', 'City guide', Plus, 'Create template', 'template-new'],
            ] as const
          ).map(([Icon, label, value, More, more, name]) => (
            <div className="compose-line" key={label}>
              <label>
                <Icon size={16} />
                {label}
              </label>
              <select>
                <option>{value}</option>
              </select>
              <ChevronDown size={13} />
              <IconButton icon={More} label={more} className={name} />
            </div>
          ))}
          <button className="starters-toggle" aria-expanded>
            Browse templates
            <ChevronDown size={13} />
          </button>
          <div className="pattern-strip">
            {starters.map((item) => (
              <button key={item.slug}>
                <img alt="" src={coverUrl(item.art, true)} />
                <span>{item.short}</span>
              </button>
            ))}
          </div>
          <div className="form-end">
            <span className="button primary">
              Create note
              <CornerDownLeft />
            </span>
          </div>
        </div>
      </div>
    </div>
  )
}
