import type { KeyboardEvent } from 'react'
import { flushSync } from 'react-dom'

/** Moves from the button that has the focus. Tab may have left it beside the chosen one. */
export function arrows(
  e: KeyboardEvent<HTMLElement>,
  steps: Record<string, number>,
  pick: (i: number) => void,
) {
  const step = steps[e.key]
  // With a modifier the arrows belong to the browser, as in going back.
  if (!step || e.altKey || e.ctrlKey || e.metaKey) return
  e.preventDefault()
  const all = [...e.currentTarget.querySelectorAll('button')]
  const next = (all.indexOf(e.target as HTMLButtonElement) + step + all.length) % all.length
  // The new layout first, so the focus scrolls to where the button will be.
  flushSync(() => pick(next))
  all[next].focus()
}
