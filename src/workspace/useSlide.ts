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
const sheetOf = (desk: HTMLElement) =>
  [...desk.children].findLast(
    (el): el is HTMLElement =>
      el.matches('.work-area, .graph-view, .study-view') && (el as HTMLElement).offsetWidth > 0,
  )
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

// Below 1000px a finger moves the sheet itself. It follows the touch, resists
// past its resting places and settles on a spring that keeps the finger's
// speed. On a wide screen a sideways trackpad swipe leans the sheet, then opens.
export function useSlide(root: RefObject<HTMLElement | null>, slide: Slide) {
  const live = useRef(slide)
  useLayoutEffect(() => {
    live.current = slide
  })
  useEffect(() => {
    const desk = root.current!
    let touch:
      | { id: number; x: number; y: number; from: number; side?: Side; sheet?: HTMLElement }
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
    function place(sheet: HTMLElement, side: Side, x: number) {
      position = x
      desk.dataset.sliding = side
      desk.style.setProperty('--open', String(Math.min(1, Math.max(0, x / extent(side)))))
      sheet.style.setProperty('translate', x + 'px', 'important')
      sheet.style.setProperty('transition', 'border-radius 0.4s, box-shadow 0.4s')
    }
    function lift(sheet: HTMLElement) {
      cancelAnimationFrame(frame)
      release = undefined
      delete desk.dataset.sliding
      desk.style.removeProperty('--open')
      sheet.style.removeProperty('translate')
      // Let the resting position apply before transitions return.
      void sheet.offsetWidth
      sheet.style.removeProperty('transition')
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
      if (e.pointerType !== 'touch') return
      if (!e.isPrimary) {
        if (touch?.side) up(e)
        touch = undefined
        return
      }
      const { still, notes, ai } = live.current
      if (still || desk.offsetWidth >= 1000 || claimed(e.target, desk)) return
      const selection = getSelection()
      if (selection && !selection.isCollapsed && desk.contains(selection.anchorNode)) return
      const resting = notes ? extent('notes') : ai ? extent('ai') : 0
      touch = { id: e.pointerId, x: e.clientX, y: e.clientY, from: resting }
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
        const settling = release && (desk.dataset.sliding as Side)
        const side: Side = settling ?? (notes ? 'notes' : ai ? 'ai' : dx > 0 ? 'notes' : 'ai')
        const sheet = sheetOf(desk)
        if (!sheet || (side === 'ai' && !hasAI && !ai)) return void (touch = undefined)
        cancelAnimationFrame(frame)
        release = undefined
        if (settling) touch.from = position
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
      const x = touch.from + dx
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
    let leaning: HTMLElement | undefined
    function rest() {
      leaning?.style.removeProperty('transition')
      leaning?.style.removeProperty('translate')
      leaning = undefined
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
      desk.removeEventListener('click', click, true)
      desk.removeEventListener('wheel', wheel)
    }
  }, [root])
}
