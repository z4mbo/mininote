import { useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react'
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
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    // Without a field to start in, wait on the dialog itself, not its Close button.
    ;(dialog.querySelector<HTMLElement>('[data-focus]') ?? dialog).focus()
    const old = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      dialog.close()
      document.body.style.overflow = old
    }
  }, [])
  return createPortal(
    <dialog
      aria-label={title}
      className={'dialog ' + className}
      ref={ref}
      tabIndex={-1}
      onCancel={(e) => {
        e.preventDefault()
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

export function useDismiss(close: () => void, enabled = true) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!enabled) return
    function outside(e: PointerEvent) {
      if (
        !ref.current?.contains(e.target as Node) &&
        !ref.current?.previousElementSibling?.contains(e.target as Node)
      )
        close()
    }
    function esc(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault()
        close()
      }
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', esc)
    }
  }, [close, enabled])
  return ref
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
  const ref = useDismiss(close)
  return (
    <div
      ref={ref}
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
