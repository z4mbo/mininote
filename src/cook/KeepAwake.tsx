import { Sun } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

export function KeepAwake() {
  const [wanted, toggle] = useState(false)
  const [active, show] = useState(false)
  const [message, tell] = useState('')
  const timer = useRef<number>(undefined)
  function info(text: string) {
    tell(text)
    clearTimeout(timer.current)
    timer.current = window.setTimeout(() => tell(''), 3600)
  }
  useEffect(() => () => clearTimeout(timer.current), [])
  useEffect(() => {
    if (!wanted) return
    let disposed = false,
      requesting = false,
      lock: WakeLockSentinel | undefined
    const release = () => {
      if (!lock) return
      const now = lock
      lock = undefined
      void now.release().catch(() => {})
    }
    const lose = () => {
      if (disposed || document.hidden) return
      toggle(false)
      show(false)
      info('This device can’t keep the screen awake.')
    }
    const refresh = async () => {
      if (document.hidden) {
        release()
        show(false)
        return
      }
      if (disposed || requesting || lock) return
      requesting = true
      try {
        const next = await navigator.wakeLock.request('screen')
        if (disposed || document.hidden) {
          void next.release().catch(() => {})
          return
        }
        if (next.released) {
          lose()
          return
        }
        lock = next
        next.addEventListener(
          'release',
          () => {
            if (next !== lock) return
            lock = undefined
            lose()
          },
          { once: true },
        )
        show(true)
        info('Screen stays awake while you cook.')
      } catch {
        if (!disposed) lose()
      } finally {
        requesting = false
      }
    }
    void refresh()
    document.addEventListener('visibilitychange', refresh)
    return () => {
      disposed = true
      document.removeEventListener('visibilitychange', refresh)
      release()
    }
  }, [wanted])
  if (!('wakeLock' in navigator)) return null
  return (
    <>
      <button
        className="recipe-wake"
        aria-label={active ? 'Screen awake' : 'Keep awake'}
        title="Keep screen awake"
        aria-pressed={active}
        onClick={() => {
          if (wanted) {
            show(false)
            info('Screen will sleep as usual.')
          }
          toggle(!wanted)
        }}
      >
        <Sun size={18} />
        <span>{active ? 'Screen awake' : 'Keep awake'}</span>
      </button>
      <span role="status" className="recipe-wake-status">
        {message}
      </span>
    </>
  )
}
