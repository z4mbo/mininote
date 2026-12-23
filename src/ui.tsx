import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ReactNode,
} from 'react'
import { X, type LucideIcon } from 'lucide-react'
import { createPortal } from 'react-dom'
import { desktop } from './core/disk'

export function Mark({ size = 34 }: { size?: number }) {
  return (
    <svg
      className="brand-mark"
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      aria-hidden="true"
    >
      <g transform="rotate(-10 20 20)">
        <path
          d="M6.5 7a3 3 0 0 1 3-3H30a3 3 0 0 1 3 3v19h-5.5a3.5 3.5 0 0 0-3.5 3.5V36H9.5a3 3 0 0 1-3-3z"
          fill="currentColor"
        />
        <path
          d="M13 13h13M13 18.5h10M13 24h6.5"
          stroke="var(--paper,#fffdf7)"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <path d="M26 35.6v-5.3a2.3 2.3 0 0 1 2.3-2.3H33z" fill="var(--accent,#db623e)" />
      </g>
    </svg>
  )
}
export function Brand() {
  return <span className="brand">mininote</span>
}

export function IconButton({
  icon: Icon,
  label,
  size = 17,
  active = false,
  className = '',
  ...rest
}: {
  icon: LucideIcon
  label: string
  size?: number
  active?: boolean
} & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      aria-label={label}
      title={label}
      className={'icon-button ' + (active ? 'active ' : '') + className}
      type="button"
      {...rest}
    >
      <Icon size={size} />
    </button>
  )
}

export function Action({
  icon: Icon,
  children,
  shortcut,
  className = '',
  ...props
}: {
  icon: LucideIcon
  children: ReactNode
  shortcut?: string
} & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" className={'action ' + className} {...props}>
      <Icon size={16} />
      <span>{children}</span>
      {shortcut && <kbd>{shortcut}</kbd>}
    </button>
  )
}

// React takes a closed surface away at once. An inert copy of it stays behind to leave.
function leave(node: HTMLElement) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const copy = node.cloneNode(true) as HTMLElement
  const parts = [copy, ...copy.querySelectorAll('*')]
  for (const part of parts) for (const name of ['id', 'name']) part.removeAttribute(name)
  copy.removeAttribute('open')
  delete copy.dataset.swap
  copy.classList.add('leaving')
  copy.setAttribute('aria-hidden', 'true')
  copy.inert = true
  node.after(copy)
  if (node instanceof HTMLDialogElement || node.popover) {
    copy.popover = 'manual'
    copy.showPopover?.()
  }
  // It sets off from where it is, even while it was still arriving.
  const { margin, transform, translate } = getComputedStyle(node)
  Object.assign(copy.style, { margin, transform, translate })
  // A copy keeps neither its scroll position nor the choice in a list.
  for (const [i, from] of [node, ...node.querySelectorAll('*')].entries()) {
    if (from.scrollTop || from.scrollLeft) parts[i].scrollTo(from.scrollLeft, from.scrollTop)
    if (from instanceof HTMLSelectElement) (parts[i] as HTMLSelectElement).value = from.value
  }
  // A copied picture is blank until it loads again. The real one is leaving anyway.
  const pictures = node.querySelectorAll('img, canvas')
  copy.querySelectorAll('img, canvas').forEach((img, i) => img.replaceWith(pictures[i]))
  // A hidden tab runs timers but no animations.
  setTimeout(() => copy.remove(), node.matches('main, [class|=tour]') ? 560 : 240)
}
// As a ref, for a surface that needs nothing else on its way out.
export const leaves = (node: HTMLElement | null) => () => leave(node!)

export function Dialog({
  title,
  close,
  children,
  className = '',
}: {
  title: string
  close: () => void
  children: ReactNode
  className?: string
}) {
  const ref = useRef<HTMLDialogElement>(null)
  // A passive cleanup runs after the dialog has left the page, too late to return focus.
  useLayoutEffect(() => {
    const dialog = ref.current!
    const opener = document.activeElement as HTMLElement | null
    dialog.showModal()
    // One dialog taking over from another shares its backdrop.
    const last = document.querySelector<HTMLElement>('.dialog.leaving')
    if (last) last.dataset.swap = dialog.dataset.swap = ''
    // Without a field to start in, wait on the dialog itself, not its Close button.
    ;(dialog.querySelector<HTMLElement>('[data-focus]') ?? dialog).focus()
    return () => {
      leave(dialog)
      dialog.close()
      // Safari can take the page for covered until its next layout. What it gives
      // the focus to before then does not get it.
      void document.body.offsetWidth
      if (document.activeElement === document.body) opener?.focus({ preventScroll: true })
    }
  }, [])
  return createPortal(
    <dialog
      aria-label={title}
      className={'dialog ' + className}
      ref={ref}
      tabIndex={-1}
      // React also passes on the cancel of a dialog or file picker inside this one.
      onCancel={(e) => {
        // One that cannot be refused is answered once the browser has closed it.
        if (e.target !== e.currentTarget || !e.cancelable) return
        e.preventDefault()
        close()
      }}
      // A second Escape may not be refused. The dialog is then put back and asked.
      onClose={(e) => {
        if (e.target !== ref.current) return
        ref.current.showModal()
        close()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div className="dialog-inside">
        <div className="dialog-heading">
          <h2>{title}</h2>
          <IconButton icon={X} label="Close" onClick={close} />
        </div>
        {children}
      </div>
    </dialog>,
    document.body,
  )
}

// The note menu lies above every pane, so none can cut it off. It hangs from its
// button within its own page, and moves over the button on a screen too short
// for both. Placed by hand, since the homepage loads this file too.
function hang(menu: HTMLElement) {
  if (!menu.showPopover) return
  menu.popover = 'manual'
  menu.showPopover()
  const button = menu.previousElementSibling!
  const line = menu.closest('.byline')!
  const pane = menu.closest('.document-scroll')!
  const view = window.visualViewport!
  let size = ''
  let up = false
  function place() {
    // A keyboard takes room away. A pinch does not, it only looks closer.
    const pinched = view.scale > 1.01
    const width = view.width * view.scale
    const height = view.height * view.scale
    const x = pinched ? 0 : view.offsetLeft
    const y = pinched ? 0 : view.offsetTop
    const inset = getComputedStyle(menu)
    const top = y + parseFloat(inset.scrollMarginTop)
    const bottom = y + height - parseFloat(inset.scrollMarginBottom)
    menu.style.maxHeight = bottom - top + 'px'
    const { offsetWidth: w, offsetHeight: h } = menu
    const page = pane.getBoundingClientRect()
    const left = Math.max(x, page.left) + parseFloat(inset.scrollMarginLeft)
    const right = Math.min(x + width, page.right) - parseFloat(inset.scrollMarginRight)
    const spot = button.getBoundingClientRect()
    const above = spot.top - 6 - h
    const below = spot.bottom + 6
    // It keeps its side while the page scrolls beneath it.
    const now = [width, height, h].join()
    if (now !== size) up = below + h > bottom && above >= top
    size = now
    const edge = Math.min(right, line.getBoundingClientRect().right)
    menu.style.left = Math.max(left, Math.min(spot.left - 10, edge - w)) + 'px'
    menu.style.top = Math.max(top, Math.min(up ? above : below, bottom - h)) + 'px'
  }
  place()
  const resized = new ResizeObserver(place)
  resized.observe(menu)
  resized.observe(pane)
  document.addEventListener('scroll', place, true)
  view.addEventListener('resize', place)
  view.addEventListener('scroll', place)
  return () => {
    resized.disconnect()
    document.removeEventListener('scroll', place, true)
    view.removeEventListener('resize', place)
    view.removeEventListener('scroll', place)
  }
}

export function Popover({
  children,
  close,
  className = '',
}: {
  children: ReactNode
  close: () => void
  className?: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const popover = ref.current!
    // Safari does not focus a button that is clicked.
    let opener = document.activeElement
    if (opener?.contains(popover)) {
      opener = popover.previousElementSibling
      ;(opener as HTMLElement | null)?.focus({ preventScroll: true })
    }
    const drop = className === 'note-menu' ? hang(popover) : undefined
    return () => {
      drop?.()
      leave(popover)
      const focus = document.activeElement
      if (focus === document.body || popover.contains(focus))
        (opener as HTMLElement | null)?.focus({ preventScroll: true })
    }
  }, [])
  useEffect(() => {
    function outside(e: Event) {
      const target = e.target as Node
      if (
        !ref.current?.contains(target) &&
        !ref.current?.previousElementSibling?.contains(target) &&
        // A press on plain text focuses the panel around it.
        !(e.type === 'focusin' && target.contains(ref.current))
      )
        close()
    }
    // Captured and stopped, so Escape closes one level and not the panel beneath.
    function esc(e: KeyboardEvent) {
      if (e.key !== 'Escape' || e.isComposing) return
      e.preventDefault()
      e.stopPropagation()
      close()
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    document.addEventListener('keydown', esc, true)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
      document.removeEventListener('keydown', esc, true)
    }
  }, [close])
  return (
    <div
      ref={ref}
      // Firefox would stop at one that scrolls. Safari puts the focus of a pressed button here.
      tabIndex={-1}
      className={'popover ' + className}
      onKeyDown={(e) => {
        if (!['ArrowDown', 'ArrowUp'].includes(e.key)) return
        const buttons = Array.from(
          e.currentTarget.querySelectorAll('button:not(:disabled)'),
        ) as HTMLButtonElement[]
        e.preventDefault()
        const index = buttons.indexOf(document.activeElement as HTMLButtonElement)
        buttons[
          (index + (e.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length
        ]?.focus()
      }}
    >
      {children}
    </div>
  )
}

export function usePreference<T>(name: string, defaultValue: T) {
  const [value, setValue] = useState<T>(() => {
    try {
      return JSON.parse(localStorage.getItem('mini:' + name) ?? 'null') ?? defaultValue
    } catch {
      return defaultValue
    }
  })
  useEffect(() => {
    try {
      localStorage.setItem('mini:' + name, JSON.stringify(value))
    } catch {
      /* memory-only preferences */
    }
  }, [name, value])
  return [value, setValue] as const
}
export const isMac = /Mac|iPad|iPhone/.test(navigator.platform)
export const mod = isMac ? '⌘' : 'Ctrl+'
export async function external(url: string) {
  const parsed = new URL(url)
  if (!['https:', 'http:', 'mailto:'].includes(parsed.protocol))
    throw new Error('Unsupported address.')
  if (desktop) {
    const { openUrl } = await import('@tauri-apps/plugin-opener')
    await openUrl(parsed.href)
  } else window.open(parsed.href, '_blank', 'noopener,noreferrer')
}
