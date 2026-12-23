import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { Check, Pause, Play } from 'lucide-react'
import { Corners } from '../workspace/Corners'
import { tourArt } from './paintings'
import { keywords, lines, printed, settled, stops, type Scene } from './tour'
import '../workspace/workspace.css'
import '../workspace/writing.css'
import '../editor/editor.css'
import './tour.css'

type Scenes = typeof import('./TourScenes')
const places = ['Catch the first train to ', 'Walk the ', 'Find a seat by the garden at ']
const covered = ['graph', 'study', 'card', 'quiz', 'template']
const last = stops.length - 1
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const blank = () => {}
// The picture the poster has loaded. A new one would be blank for a moment.
const picture = document.querySelector('.tour-poster img, .tour-book .note-cover img')
function hang(cover: HTMLElement | null) {
  if (picture) cover?.append(picture)
}

/** The page of the poster. Whatever comes over it is in TourScenes. */
function Page({
  scene,
  cue,
  paused,
  scenes,
}: {
  scene: Scene
  cue: number
  paused: boolean
  scenes?: Scenes
}) {
  const margin = scene === 'margin'
  const ai = margin || scene === 'scan' || scene === 'graph' || (scene === 'edit' && cue !== 2)
  const view = covered.includes(scene)
  return (
    <div className={'tour-book' + (ai ? ' tour-ai' : '') + (view ? ' tour-covered' : '')}>
      <div className="work-area">
        <div className="document-scroll">
          {scenes && scene === 'passage' && cue === 1 ? (
            <scenes.SavedPage />
          ) : (
            <>
              <div className="note-cover wash-cover kyoto" ref={hang}>
                {!picture && <img {...tourArt} alt="" />}
              </div>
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
                  {scenes && scene === 'blocks' && cue === 0 ? (
                    <scenes.BlockMenu />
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
                  {scenes && scene === 'links' ? (
                    <scenes.LinkLine done={cue === 1} />
                  ) : margin || scene === 'write' ? (
                    // Its own element in each scene, so none keeps what was typed in another.
                    <p className="tour-writing" key={scene}>
                      {margin ? (
                        <span className="tour-cited">{lines.write}</span>
                      ) : (
                        <>
                          <span data-typewriter={lines.write} />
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
      {scenes && <scenes.Companion scene={scene} cue={cue} />}
      {scenes && view && <scenes.View scene={scene} paused={paused} />}
      <Corners ai={ai} back={view ? blank : undefined} />
      {scenes && scene === 'scan' && (
        <scenes.Tracing from=".tour-list > :last-child mark" to="div.tour-choice:last-of-type" />
      )}
      {scenes && margin && (
        <scenes.Tracing
          key={cue}
          from={cue ? '.tour-list > :nth-child(2) .tour-cited' : 'p .tour-cited'}
          to=".tour-remarks .near h4 > span"
        />
      )}
    </div>
  )
}

export default function Example() {
  // Still is a finished picture: the first one, or one chosen on the slider.
  const [{ stop, mode }, go] = useState<{ stop: number; mode: 'still' | 'playing' | 'paused' }>({
    stop: 0,
    mode: 'still',
  })
  const [scenes, prepare] = useState<Scenes>()
  const [failed, fail] = useState(false)
  const [visible, show] = useState(false)
  const host = useRef<HTMLDivElement>(null)
  const elapsed = useRef(settled(0))
  const playing = mode === 'playing'
  const waiting = !scenes && !failed && (playing || stop > 0)
  // Until the scenes have loaded, the page of the poster stays.
  const shown = scenes ? stop : 0
  const [scene, cue, caption] = stops[shown]

  function load() {
    if (scenes) return
    fail(false)
    import('./TourScenes').then(prepare, () => {
      elapsed.current = settled(0)
      go({ stop: 0, mode: 'still' })
      fail(true)
    })
  }
  function toggle() {
    if (playing) return go({ stop, mode: 'paused' })
    const again = stop === last && mode === 'still'
    if (again) elapsed.current = settled(0)
    go({ stop: again ? 0 : stop, mode: 'playing' })
    load()
  }
  function choose(stop: number) {
    elapsed.current = settled(stop)
    go({ stop, mode: 'still' })
    load()
  }
  function print() {
    // Never the field of the scene before, which may still be on the page.
    const field = host.current?.querySelector<HTMLElement>('[data-typewriter]:not(.leaving *)')
    if (!field) return
    const line = field.dataset.typewriter!
    const text = reduced.matches ? line : printed(scene, line, elapsed.current)
    if (field.textContent !== text) field.textContent = text
  }
  useLayoutEffect(print, [shown, mode, scenes])
  // Motion is only ever asked for here. A change of the system setting can end it, not begin it.
  useEffect(() => {
    if (!playing) return
    function rest() {
      if (reduced.matches) go((now) => ({ ...now, mode: 'paused' }))
    }
    const io = new IntersectionObserver(([entry]) => show(entry.intersectionRatio > 0.31), {
      threshold: [0, 0.31, 0.32],
    })
    io.observe(host.current!)
    reduced.addEventListener('change', rest)
    return () => {
      io.disconnect()
      reduced.removeEventListener('change', rest)
    }
  }, [playing])
  useEffect(() => {
    if (!scenes || !playing || !visible) return
    let token = 0,
      previous = performance.now(),
      lastDraw = 0
    function play(time: number) {
      elapsed.current += Math.max(0, Math.min(100, time - previous))
      previous = time
      if (elapsed.current >= stops[stop][3]) {
        // It is told once, and rests on the page it began with.
        const over = stop === last
        elapsed.current = over ? settled(0) : 0
        go(over ? { stop: 0, mode: 'still' } : { stop: stop + 1, mode: 'playing' })
        return
      }
      if (time - lastDraw > 32) {
        lastDraw = time
        print()
      }
      token = requestAnimationFrame(play)
    }
    token = requestAnimationFrame(play)
    return () => cancelAnimationFrame(token)
  }, [scenes, playing, visible, stop])

  return (
    <>
      <div
        ref={host}
        inert
        aria-hidden="true"
        // Out of view a scene waits where it is. On pause it finishes what it began.
        className={
          'demo-border' +
          (mode === 'still' ? ' tour-still' : playing && !visible ? ' tour-waiting' : '')
        }
      >
        <div className={'workspace demo frame-' + scene} data-scene={scene} data-cue={cue}>
          <Page scene={scene} cue={cue} paused={!playing || !visible} scenes={scenes} />
          {scenes && <scenes.Over scene={scene} cue={cue} />}
        </div>
      </div>
      <div className="tour-caption" role="group" aria-label="Product tour">
        <button type="button" onClick={toggle}>
          {playing ? <Pause size={14} /> : <Play size={14} />}
          {playing ? 'Pause the tour' : 'Play the tour'}
        </button>
        <input
          type="range"
          min={0}
          max={last}
          value={stop}
          aria-label="Tour scene"
          aria-valuetext={`${stop + 1} of ${stops.length}: ${stops[stop][2]}`}
          onChange={(e) => choose(e.target.valueAsNumber)}
          style={{ '--at': stop / last } as CSSProperties}
        />
        <p>
          {!failed && <span key={shown}>{caption}</span>}
          <span role="status">
            {failed
              ? 'The tour didn’t load. Play it to try again.'
              : waiting && <small>Loading…</small>}
          </span>
        </p>
        <a href="/app">Open Mininote</a>
      </div>
    </>
  )
}
