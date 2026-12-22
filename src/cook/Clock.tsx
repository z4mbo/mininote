import { Bell, Pause, Play, Timer, X } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { IconButton } from '../ui'
import { type Duration, displayTime } from './recipe'

export type TimerState = { step: number; total: number } & ({ end: number } | { ms: number })

function milliseconds(clock: TimerState) {
  return 'end' in clock ? Math.max(0, clock.end - Date.now()) : clock.ms
}
export function Clock({
  timer,
  setTimer,
  offer,
  step,
  jump,
}: {
  timer: TimerState | null
  setTimer: (state: TimerState | null) => void
  offer?: Duration
  step: number
  jump: (index: number) => void
}) {
  const [remaining, tick] = useState(0)
  useEffect(() => {
    if (!timer) return
    const read = () => tick(Math.ceil(milliseconds(timer) / 1000))
    read()
    if (!('end' in timer)) return
    const handle = window.setInterval(() => {
      read()
      if (!milliseconds(timer)) clearInterval(handle)
    }, 250)
    document.addEventListener('visibilitychange', read)
    return () => {
      clearInterval(handle)
      document.removeEventListener('visibilitychange', read)
    }
  }, [timer])
  // Starting or ending a timer takes away the button just pressed.
  const running = !!timer
  const was = useRef(running)
  const next = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => {
    if (was.current !== running && document.activeElement === document.body) next.current?.focus()
    was.current = running
  }, [running])
  if (!timer)
    return offer ? (
      <button
        ref={next}
        className="recipe-start"
        aria-label={'Start timer for ' + offer.label}
        title="Visual countdown while the recipe is open"
        onClick={() => {
          tick(offer.seconds)
          setTimer({ step, total: offer.seconds, end: Date.now() + offer.seconds * 1000 })
        }}
      >
        <Timer size={17} />
        {offer.label}
        <Play size={13} fill="currentColor" />
      </button>
    ) : null

  const live = 'end' in timer
  const fixed = { step: timer.step, total: timer.total }
  return (
    <div className={'recipe-clock' + (!remaining ? ' complete' : '')}>
      <button
        ref={next}
        className="timer-origin"
        aria-label={'Go to timer on step ' + (timer.step + 1)}
        onClick={() => jump(timer.step)}
      >
        {remaining ? (
          <svg
            width="26"
            height="26"
            viewBox="0 0 30 30"
            className="time-face"
            fill="none"
            strokeWidth="2"
            aria-hidden="true"
          >
            <circle cx="15" cy="15" r="13" stroke="var(--line)" />
            <circle
              cx="15"
              cy="15"
              r="13"
              stroke="var(--accent)"
              pathLength="1"
              strokeDasharray="1"
              strokeDashoffset={Math.max(0, 1 - remaining / timer.total)}
              transform="rotate(-90 15 15)"
              strokeLinecap="round"
            />
            <path
              stroke="currentColor"
              d="M15 7.5V15L20 18"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="1.6"
            />
          </svg>
        ) : (
          <Bell size={20} />
        )}
        <span>Step {timer.step + 1}</span>
      </button>
      <span role="timer" aria-label="Time remaining">
        {displayTime(remaining)}
      </span>
      <span role="status" className={remaining && live ? 'sr-only' : 'timer-state'}>
        {remaining ? (live ? '' : 'Paused') : 'Time’s up'}
      </span>
      {remaining > 0 && (
        <IconButton
          icon={live ? Pause : Play}
          size={16}
          label={live ? 'Pause timer' : 'Resume timer'}
          onClick={() => {
            const ms = milliseconds(timer)
            if (!ms) {
              tick(0)
              return
            }
            setTimer(live ? { ...fixed, ms } : { ...fixed, end: Date.now() + ms })
          }}
        />
      )}
      <IconButton
        icon={X}
        size={17}
        label={remaining ? 'Cancel timer' : 'Dismiss timer'}
        onClick={() => setTimer(null)}
      />
    </div>
  )
}
