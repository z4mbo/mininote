import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'

export type Side = 'notes' | 'ai'
type Slide = {
  notes: boolean
  ai: boolean
  // Whether there is an assistant to uncover, and whether the page may move.
  hasAI: boolean
  still: boolean
  show: (side: Side, open: boolean) => void
}
// Graph and Study lie over the page, so they come first.
const sheetOf = (desk: HTMLElement) =>
  desk.querySelector<HTMLElement>(':scope > :is(.graph-view, .study-view):not(.leaving)') ??
  desk.querySelector<HTMLElement>(':scope > .work-area')
// Anything that already uses sideways movement keeps it.
function claimed(target: EventTarget | null, desk: HTMLElement) {
  if (!(target instanceof Element)) return true
  if (target.closest('input, select, .popover, .graph-canvas, .study-card')) return true
  for (let el: Element | null = target; el && el !== desk; el = el.parentElement)
    if (
      el.scrollWidth > el.clientWidth + 1 &&
      /auto|scroll/.test(getComputedStyle(el).overflowX) &&
      !el.matches('.document-scroll, .side-nav, .ai-scroll')
    )
      return true
  return false
}

// A finger moves the sheet itself. It follows the touch, resists past its
// resting places and settles on a spring that keeps the finger's speed. Below
// 1000px the sheet slides whole, on a wider screen it gives up that margin.
// A sideways trackpad swipe leans the sheet, then opens.
export function useSlide(root: RefObject<HTMLElement | null>, slide: Slide) {
  const live = useRef(slide)
  useLayoutEffect(() => {
    live.current = slide
  })
  useEffect(() => {
    const desk = root.current!
    let touch:
      | { id: number; x: number; y: number; from?: number; side?: Side; sheet?: HTMLElement }
      | undefined
    let trace: { x: number; t: number }[] = []
    let frame = 0
    let position = 0
    let release: (() => void) | undefined
    let moved = 0

    const extent = (side: Side) =>
      side === 'notes'
        ? desk.querySelector<HTMLElement>('.sidebar')!.offsetWidth
        : -(
            desk.querySelector<HTMLElement>(':scope > .assistant')?.offsetWidth ??
            Math.min(400, desk.offsetWidth - 26)
          )
    const wide = () => desk.offsetWidth >= 1000
    // Where the sheet is at this moment, moving or not.
    function where(sheet: HTMLElement, side: Side) {
      const now = getComputedStyle(sheet)
      if (!wide()) return parseFloat(now.translate) || 0
      return side === 'notes' ? parseFloat(now.marginLeft) : -parseFloat(now.marginRight)
    }
    function place(sheet: HTMLElement, side: Side, x: number) {
      position = x
      desk.dataset.sliding = side
      desk.style.setProperty('--open', String(Math.min(1, Math.max(0, x / extent(side)))))
      const [near, far] = side === 'notes' ? ['left', 'right'] : ['right', 'left']
      if (wide())
        sheet.style.setProperty('margin-' + near, (side === 'notes' ? x : -x) + 'px', 'important')
      else sheet.style.setProperty('translate', x + 'px', 'important')
      sheet.style.setProperty(
        'transition',
        `border-radius 0.4s, box-shadow 0.4s, margin-block 0.4s, margin-${far} 0.4s`,
      )
    }
    function lift(sheet: HTMLElement) {
      cancelAnimationFrame(frame)
      release = undefined
      delete desk.dataset.sliding
      desk.style.removeProperty('--open')
      for (const name of ['translate', 'margin-left', 'margin-right', 'transition'])
        sheet.style.removeProperty(name)
    }
    function settle(sheet: HTMLElement, side: Side, target: number, speed: number) {
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) return lift(sheet)
      let x = position
      let v = speed * 1000
      let last = performance.now()
      release = () => lift(sheet)
      const step = (now: number) => {
        // Small fixed steps stay stable when a frame is late.
        for (let left = Math.min(0.05, (now - last) / 1000); left > 0; left -= 0.004) {
          const dt = Math.min(left, 0.004)
          v += (-360 * (x - target) - 33 * v) * dt
          x += v * dt
        }
        last = now
        if (Math.abs(x - target) < 0.4 && Math.abs(v) < 12) return lift(sheet)
        place(sheet, side, x)
        frame = requestAnimationFrame(step)
      }
      frame = requestAnimationFrame(step)
    }

    function down(e: PointerEvent) {
      // Only the click of the drag itself is blocked, not the next tap.
      moved = 0
      if (e.pointerType !== 'touch') return
      if (!e.isPrimary) {
        if (touch?.side) up(e)
        touch = undefined
        return
      }
      if (live.current.still || claimed(e.target, desk)) return
      const selection = getSelection()
      if (selection && !selection.isCollapsed && desk.contains(selection.anchorNode)) return
      touch = { id: e.pointerId, x: e.clientX, y: e.clientY }
      trace = [{ x: e.clientX, t: e.timeStamp }]
    }
    function move(e: PointerEvent) {
      if (!touch || e.pointerId !== touch.id) return
      const { notes, ai, hasAI, show } = live.current
      let dx = e.clientX - touch.x
      if (!touch.side) {
        const dy = Math.abs(e.clientY - touch.y)
        if (dy > 10 && dy > Math.abs(dx)) return void (touch = undefined)
        if (Math.abs(dx) < 9 || Math.abs(dx) < dy * 1.3) return
        const sheet = sheetOf(desk)
        if (!sheet) return void (touch = undefined)
        // A sheet that is still on its way is caught where it is.
        const at = wide() ? 0 : where(sheet, 'notes')
        const lean = Math.abs(at) > 1 ? at : notes && ai ? -dx : notes ? 1 : ai ? -1 : dx
        const side: Side = lean > 0 ? 'notes' : 'ai'
        if (side === 'ai' && !hasAI && !ai) return void (touch = undefined)
        // Another view may have brought another sheet since.
        if (desk.dataset.sliding !== side || !sheet.style.transition) release?.()
        cancelAnimationFrame(frame)
        release = undefined
        touch.from = where(sheet, side)
        touch.side = side
        touch.sheet = sheet
        // Begin where the finger is, without a jump of the threshold.
        touch.x = e.clientX
        dx = 0
        try {
          desk.setPointerCapture(e.pointerId)
        } catch {
          // The finger has already left.
        }
        if (!(side === 'notes' ? notes : ai)) show(side, true)
      }
      trace.push({ x: e.clientX, t: e.timeStamp })
      if (trace.length > 6) trace.shift()
      const full = extent(touch.side)
      const [low, high] = full > 0 ? [0, full] : [full, 0]
      const x = touch.from! + dx
      const over = x < low ? x - low : x > high ? x - high : 0
      place(touch.sheet!, touch.side, x - over + (over * 46) / (46 + Math.abs(over) * 1.4))
    }
    function up(e: PointerEvent) {
      const held = touch
      if (!held || (e.isPrimary && e.pointerId !== held.id)) return
      touch = undefined
      if (!held.side || !held.sheet) return
      moved = performance.now()
      const recent = trace.filter((p) => e.timeStamp - p.t < 90)
      const [a, b] = [recent[0], recent.at(-1)]
      // A touch the browser takes away was not thrown.
      const thrown = e.type === 'pointerup' && a && b && b.t > a.t
      const speed = thrown ? (b.x - a.x) / (b.t - a.t) : 0
      const full = extent(held.side)
      const open = (position + speed * 190) / full > 0.5
      live.current.show(held.side, open)
      settle(held.sheet, held.side, open ? full : 0, speed)
    }
    // Scrollers the style sheet does not name, such as a short block of code,
    // would otherwise take the finger back.
    function keep(e: TouchEvent) {
      if (touch?.side && e.cancelable) e.preventDefault()
    }
    // Letting go of the visible edge must not also count as a tap on it.
    function click(e: MouseEvent) {
      if (performance.now() - moved < 350) {
        e.stopPropagation()
        e.preventDefault()
      }
    }

    let sum = 0
    let spent = false
    let quiet: ReturnType<typeof setTimeout>
    let leaning: HTMLElement | null = null
    function rest() {
      leaning?.style.removeProperty('transition')
      leaning?.style.removeProperty('translate')
      leaning = null
    }
    function wheel(e: WheelEvent) {
      const { still, notes, ai, hasAI, show } = live.current
      if (still || e.ctrlKey || e.shiftKey || e.deltaMode || desk.matches('.demo')) return
      if (Math.abs(e.deltaX) < Math.abs(e.deltaY) * 1.6 || claimed(e.target, desk)) return
      clearTimeout(quiet)
      quiet = setTimeout(() => {
        sum = 0
        spent = false
        rest()
      }, 170)
      if (spent) return
      sum -= e.deltaX
      const right = sum > 0
      const act: [Side, boolean] | undefined = right
        ? ai
          ? ['ai', false]
          : notes
            ? undefined
            : ['notes', true]
        : notes
          ? ['notes', false]
          : ai || !hasAI
            ? undefined
            : ['ai', true]
      if (!act) return
      if (Math.abs(sum) > 110) {
        spent = true
        rest()
        show(...act)
        return
      }
      leaning = sheetOf(desk)
      leaning?.style.setProperty('transition', 'translate 0.12s ease-out')
      leaning?.style.setProperty('translate', sum * 0.24 + 'px')
    }
    desk.addEventListener('pointerdown', down)
    desk.addEventListener('pointermove', move)
    desk.addEventListener('pointerup', up)
    desk.addEventListener('pointercancel', up)
    desk.addEventListener('touchmove', keep, { passive: false })
    desk.addEventListener('click', click, true)
    desk.addEventListener('wheel', wheel, { passive: true })
    return () => {
      release?.()
      clearTimeout(quiet)
      cancelAnimationFrame(frame)
      desk.removeEventListener('pointerdown', down)
      desk.removeEventListener('pointermove', move)
      desk.removeEventListener('pointerup', up)
      desk.removeEventListener('pointercancel', up)
      desk.removeEventListener('touchmove', keep)
      desk.removeEventListener('click', click, true)
      desk.removeEventListener('wheel', wheel)
    }
  }, [root])
}
