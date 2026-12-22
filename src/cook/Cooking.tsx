import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronLeft,
  ClipboardList,
  RotateCcw,
  X,
} from 'lucide-react'
import { Dialog, IconButton } from '../ui'
import { asRecipe, duration, type Recipe } from './recipe'
import { Artwork } from '../workspace/Covers'
import { Vessel } from './Vessel'
import { KeepAwake } from './KeepAwake'
import { Clock, type TimerState } from './Clock'
import './cooking.css'

type Props = { name: string; cover?: string; coverY?: number; text: string; close: () => void }

export default function Cooking(props: Props) {
  // A background sync must not change the quantities or step under the cook's finger.
  const [original] = useState(() => ({ ...props, recipe: asRecipe(props.text) }))
  if (!original.recipe)
    return (
      <Dialog title="Cooking mode" close={props.close}>
        This note needs an Ingredients list and Method steps.
      </Dialog>
    )
  return (
    <Session
      {...original}
      recipe={original.recipe}
      close={props.close}
      changed={props.text !== original.text}
    />
  )
}

function Session({
  name,
  cover,
  coverY,
  close,
  changed,
  recipe,
}: { changed: boolean; recipe: Recipe } & Props) {
  const [packed, check] = useState<Set<number>>(() => new Set())
  const [step, move] = useState(0)
  const [preparing, list] = useState(true)
  const [timer, setTimer] = useState<TimerState | null>(null)
  const [confirm, warn] = useState(false)
  const [reverse, flip] = useState(false)
  const body = useRef<HTMLDivElement>(null)
  const swipe = useRef<{ x: number; y: number }>(undefined)
  const { ingredients, steps, after, summary } = recipe
  const completed = step === steps.length
  const current = steps[step]
  const label = completed ? 'Finished' : 'Step ' + (step + 1) + ' of ' + steps.length
  const offer = current && !timer ? duration(current) : undefined
  function leave() {
    if (timer && ('ms' in timer || timer.end > Date.now())) warn(true)
    else close()
  }
  function go(to: number) {
    const target = Math.min(steps.length, Math.max(0, to))
    flip(target < step)
    move(target)
    list(false)
  }
  useLayoutEffect(() => {
    if (body.current) body.current.scrollTop = 0
  }, [step, preparing])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (confirm || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.isComposing)
        return
      const small = window.matchMedia('(max-width:760px)').matches
      const intro = small && preparing
      if (e.key === 'ArrowRight') go(intro ? step : step + 1)
      else if (e.key === 'ArrowLeft') {
        if (small && step === 0) list(true)
        else go(step - 1)
      } else if (e.key === 'Home') go(0)
      else if (e.key === 'End') go(steps.length - 1)
      else return
      e.preventDefault()
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  })
  return (
    <Dialog
      title="Cooking mode"
      close={leave}
      className={'cook-dialog ' + (preparing ? 'cook-prep' : 'cook-method')}
    >
      <div className="recipe-tools">
        <button type="button" className="recipe-back" onClick={() => list(true)}>
          <ChevronLeft size={17} />
          Ingredients
        </button>
        <KeepAwake />
        <IconButton label="Close cooking mode" icon={X} size={19} onClick={leave} />
      </div>
      <div
        className="recipe-spread"
        onTouchStart={(e) => {
          const t = e.touches[0]
          swipe.current = e.touches.length === 1 ? { x: t.clientX, y: t.clientY } : undefined
        }}
        onTouchCancel={() => {
          swipe.current = undefined
        }}
        onTouchEnd={(e) => {
          const start = swipe.current
          swipe.current = undefined
          if (!start || e.touches.length) return
          const dx = e.changedTouches[0].clientX - start.x,
            dy = e.changedTouches[0].clientY - start.y
          if (Math.abs(dx) < 63 || Math.abs(dx) < Math.abs(dy) * 1.8) return
          const small = window.matchMedia('(max-width:760px)').matches
          if (small && preparing) {
            if (dx < 0) list(false)
            return
          }
          if (small && dx > 0 && step === 0) {
            list(true)
            return
          }
          go(dx < 0 ? step + 1 : step - 1)
        }}
      >
        <section className="recipe-prep" aria-label="Prepare ingredients">
          <header>
            <div className="prep-portrait" aria-hidden="true">
              <Artwork id={cover || 'katakura'} y={coverY} />
            </div>
            <h2>{name}</h2>
            {summary && <p>{summary}</p>}
          </header>
          <div className="prep-progress">
            <h3>Ingredients</h3>
            <span role="status">
              {packed.size} of {ingredients.length} ready
            </span>
            <div className="prep-rule">
              <i style={{ transform: 'scaleX(' + packed.size / ingredients.length + ')' }} />
            </div>
          </div>
          <div className="prep-checks">
            {ingredients.map(({ name: ingredient, group }, i) => (
              <Fragment key={i}>
                {group && group !== ingredients[i - 1]?.group && <h4>{group}</h4>}
                <label>
                  <input
                    type="checkbox"
                    checked={packed.has(i)}
                    onChange={() =>
                      check((last) => {
                        const next = new Set(last)
                        if (next.has(i)) next.delete(i)
                        else next.add(i)
                        return next
                      })
                    }
                  />
                  <span className="prep-box">
                    <Check size={14} strokeWidth={2.25} />
                  </span>
                  <span>{ingredient}</span>
                </label>
              </Fragment>
            ))}
          </div>
          <p className="prep-disclaimer">Checks reset when you close the recipe.</p>
          <footer>
            <button
              type="button"
              className="recipe-reset"
              disabled={!packed.size}
              onClick={() => check(new Set())}
            >
              <RotateCcw size={14} />
              Reset list
            </button>
            <span>Only for this session</span>
            <button className="recipe-start-steps" onClick={() => go(step)}>
              {step === 0 ? 'Start cooking' : completed ? 'Finish' : 'Continue'}
              <ArrowRight size={17} />
            </button>
          </footer>
        </section>
        <section aria-label="Method" className="recipe-method">
          <div
            className="step-scroll"
            ref={body}
            tabIndex={0}
            role="region"
            aria-label="Cooking directions"
          >
            <div className="step-inner">
              <Vessel cover={cover} y={coverY} />
              <div
                className={'directions' + (reverse ? ' backward' : '')}
                key={step}
                aria-live="polite"
                aria-atomic="true"
              >
                <span>{label}</span>
                {!completed ? (
                  <p
                    className={
                      current.length > 225 ? 'verbose' : current.length > 121 ? 'medium' : ''
                    }
                  >
                    {/* An amount stays with its unit. */}
                    {current.replace(/(\d) (?=\p{L})/gu, '$1\u00a0')}
                  </p>
                ) : (
                  <>
                    <h3>Enjoy your meal.</h3>
                    {after.length > 0 && (
                      <div className="recipe-after">
                        <h4>Next time</h4>
                        {after.map((line, i) => (
                          <p key={i}>{line}</p>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
          <div className={'recipe-timing' + (timer ? ' running' : '')}>
            <Clock timer={timer} setTimer={setTimer} step={step} offer={offer} jump={go} />
          </div>
          <footer className="recipe-nav">
            <button
              className="recipe-previous"
              type="button"
              aria-label="Back to previous step"
              disabled={step === 0}
              onClick={() => go(step - 1)}
            >
              <ArrowLeft size={19} />
              <span>Back</span>
            </button>
            <div className="step-index" aria-label="Go to step" role="group">
              {steps.length <= 5 ? (
                steps.map((_, i) => (
                  <button
                    type="button"
                    key={i}
                    aria-current={i === step ? 'step' : undefined}
                    aria-label={'Step ' + (i + 1)}
                    onClick={() => go(i)}
                  >
                    <i />
                  </button>
                ))
              ) : (
                <label>
                  <ClipboardList size={16} />
                  Steps
                  <select
                    aria-label="Jump to step"
                    value={Math.min(step, steps.length - 1)}
                    onChange={(e) => go(Number(e.target.value))}
                  >
                    {steps.map((text, i) => (
                      <option value={i} key={i}>
                        {i + 1} · {text.slice(0, 40)}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
            <button
              type="button"
              className="recipe-next"
              onClick={() => (completed ? leave() : go(step + 1))}
            >
              {completed ? 'Done' : step === steps.length - 1 ? 'Finish' : 'Next step'}{' '}
              {completed ? <Check size={17} /> : <ArrowRight size={18} />}
            </button>
          </footer>
        </section>
      </div>

      {changed && (
        <div className="recipe-update" role="status">
          This note changed. Reopen cooking mode for the latest version.
        </div>
      )}
      {confirm && (
        <Dialog title="Stop the timer?" close={() => warn(false)} className="recipe-leave">
          <p>The countdown only runs while this recipe is open.</p>
          <div>
            <button className="button quiet" onClick={() => warn(false)} data-focus>
              Keep cooking
            </button>
            <button
              type="button"
              className="button"
              onClick={() => {
                warn(false)
                close()
              }}
            >
              Stop and close
            </button>
          </div>
        </Dialog>
      )}
    </Dialog>
  )
}
