import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { computePosition, autoUpdate, inline, flip, shift, offset } from '@floating-ui/dom'
import { ArrowUpRight, CornerDownLeft, Plus, X } from 'lucide-react'
import type { Editor } from '@tiptap/core'
import type { Note } from '../core/model'
import { linkIndex } from '../core/links'
import { dirname, title } from '../core/paths'
import { Ink } from '../ai/Ink'
import { Artwork } from '../workspace/Covers'
import { IconButton, mod } from '../ui'
import { caretLink, internalLink } from './wiki'
import './peek.css'

type Link = NonNullable<ReturnType<typeof internalLink>>
type Preview = Link & { key: boolean; x?: number; y?: number }
type Props = {
  editor: Editor | null
  source?: Note
  notes: Note[]
  open: (value: string, kind: 'wiki' | 'md') => void
  ask?: (target: Note) => void
}

function decode(value: string) {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}
function summary(text: string, heading: string) {
  if (heading) {
    for (const line of text.matchAll(/^#{1,6}\s+([^\n\r]+)/gm)) {
      if (line[1].trim().toLowerCase() === heading.toLowerCase()) {
        text = text.slice(line.index + line[0].length)
        break
      }
    }
  }
  return text
    .replace(/^\uFEFF?---\r?\n[\s\S]*?\n(?:---|\.\.\.)(?=\r?\n|$)/, '')
    .slice(0, 1600)
    .replace(/!\[\[[^\]\n]*\]\]|!\[[^\]\n]*\]\([^\n)]*\)/g, '')
    .replace(/\[\[([^\[\]\n|]+)(?:\|([^\]\n]+))?\]\]/g, (_, name, alias) => alias || name)
    .replace(/\[([^\]\n[]+)\]\([^\n)]*\)/g, '$1')
    .replace(/^[ \t]*(?:#+[ \t]+|[-*] (?:\[[xX ]\][ \t]*)?|> )/gm, '')
    .replace(/[*_\x60~]+/g, '')
    .trim()
    .split(/\r?\n\s*\r?\n/)[0]
    .replace(/\s+/g, ' ')
    .slice(0, 360)
}

export function usePeek({ editor, source, notes, open, ask }: Props) {
  const [preview, set] = useState<Preview>()
  const layer = useRef<HTMLDivElement>(null)
  const timer = useRef<number>(0)
  const stay = () => clearTimeout(timer.current)
  function close(restore = false) {
    stay()
    set(undefined)
    if (restore && editor && !editor.isDestroyed) editor.view.focus()
  }
  function later() {
    stay()
    timer.current = window.setTimeout(() => set(undefined), 180)
  }
  useEffect(() => {
    if (!editor || editor.isDestroyed || !source) return
    const area = editor.view.dom
    const onHover = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || e.buttons || !editor.state.selection.empty) return
      const link = internalLink(e.target as Element)
      if (!link) return
      stay()
      if (link.anchor === preview?.anchor) return
      timer.current = window.setTimeout(() => {
        if (
          link.anchor.isConnected &&
          link.anchor.matches(':hover') &&
          !document.querySelector('dialog[open]')
        )
          set({ ...link, key: false, x: e.clientX, y: e.clientY })
      }, 380)
    }
    const leave = (e: PointerEvent) => {
      const link = internalLink(e.target as Element)
      if (!link || (e.relatedTarget instanceof Node && link.anchor.contains(e.relatedTarget)))
        return
      if (!preview?.key) later()
    }
    const context = (e: MouseEvent) => {
      const link = internalLink(e.target as Element)
      if (!link || !matchMedia('(pointer:coarse)').matches) return
      e.preventDefault()
      stay()
      set({ ...link, key: true })
    }
    const end = () => close()
    area.addEventListener('pointerover', onHover)
    area.addEventListener('pointerout', leave)
    area.addEventListener('contextmenu', context)
    editor.on('update', end)
    return () => {
      stay()
      area.removeEventListener('pointerover', onHover)
      area.removeEventListener('pointerout', leave)
      area.removeEventListener('contextmenu', context)
      editor.off('update', end)
    }
  }, [editor, source?.id, preview])
  useLayoutEffect(() => {
    const card = layer.current
    if (!preview || !card) return
    const { anchor, x, y } = preview
    let disposed = false
    const stop = autoUpdate(anchor, card, () => {
      if (!anchor.isConnected) {
        close()
        return
      }
      void computePosition(anchor, card, {
        strategy: 'fixed',
        placement: 'bottom',
        middleware: [
          inline({ x, y }),
          offset(4),
          flip({ padding: 12 }),
          shift({ padding: 12, crossAxis: true }),
        ],
      }).then((pos) => {
        if (disposed) return
        card.dataset.side = pos.placement
        Object.assign(card.style, { left: pos.x + 'px', top: pos.y + 'px', visibility: 'visible' })
      })
    })
    const outside = (e: Event) => {
      if (!card.contains(e.target as Node)) close()
    }
    function key(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        close(preview?.key)
      } else if (!card?.contains(e.target as Node)) close()
    }
    const frame = preview.key
      ? requestAnimationFrame(() => card.querySelector('button')?.focus({ preventScroll: true }))
      : 0
    document.addEventListener('keydown', key, true)
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('scroll', outside, true)
    return () => {
      disposed = true
      cancelAnimationFrame(frame)
      stop()
      document.removeEventListener('keydown', key, true)
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('scroll', outside, true)
    }
  }, [preview])

  function shortcut(e: KeyboardEvent) {
    if (!editor || e.isComposing || e.key !== 'Enter' || !(e.ctrlKey || e.altKey || e.metaKey))
      return false
    const link = caretLink(editor.view)
    if (!link) return false
    stay()
    if (e.altKey && source) set({ ...link, key: true })
    else open(link.value, link.kind)
    return true
  }
  if (!preview || !source) return { shortcut }
  const note = linkIndex(notes)(preview.value, source.path, preview.kind)
  const [file, heading = ''] = preview.value.split('#').map(decode)
  const name = title(note?.path ?? file)
  const location = note ? dirname(note.path) : dirname(file)
  const label = heading || name || 'Untitled'
  const context = heading ? name : location
  const activate = () => {
    close()
    open(preview.value, preview.kind)
  }
  const both = note && note.id !== source.id && ask
  const tasks =
    note && !heading
      ? [...note.text.slice(0, 20000).matchAll(/^[ \t]*[-*] \[([ xX])\][ \t]+([^\r\n]+)/gm)]
      : []
  const content = createPortal(
    <div
      ref={layer}
      className="link-card-position"
      style={{ visibility: 'hidden' }}
      onPointerEnter={stay}
      onPointerLeave={() => {
        if (!preview.key) later()
      }}
      onBlur={(e) => {
        if (preview.key && !e.currentTarget.contains(e.relatedTarget)) close()
      }}
    >
      <div role="dialog" aria-label="Note preview" className="note-peek">
        <button
          className="link-card-open"
          aria-label={(note ? 'Open ' : 'Create ') + label}
          onClick={activate}
        >
          {note?.cover && (
            <span className="link-card-art">
              <Artwork id={note.cover} y={note.coverY} />
            </span>
          )}
          <span className="link-card-copy">
            {context && <small>{context}</small>}
            <strong>{label}</strong>
            <span>
              {note
                ? summary(note.text, heading) || 'Blank page'
                : 'There’s no note here yet. Create one from this link.'}
            </span>
            {!!tasks.length && (
              <span className="link-card-tasks">
                {tasks.slice(0, 3).map((task, i) => (
                  <span key={i} data-done={task[1] !== ' '}>
                    {summary(task[2], '')}
                  </span>
                ))}
                {tasks.length > 3 && <small>+{tasks.length - 3} more</small>}
              </span>
            )}
          </span>
        </button>
        <div className="link-card-actions">
          <button onClick={activate}>
            {note ? <ArrowUpRight size={15} /> : <Plus size={15} />}
            {note ? 'Open note' : 'New note'}
            <kbd>{preview.key ? <CornerDownLeft size={12} /> : mod + '↵'}</kbd>
          </button>
          {both && (
            <button
              onClick={() => {
                close()
                ask(note)
              }}
            >
              <Ink />
              Ask about both
            </button>
          )}
          {preview.key && (
            <IconButton icon={X} size={14} label="Close preview" onClick={() => close(true)} />
          )}
        </div>
      </div>
    </div>,
    document.body,
  )
  return { shortcut, content }
}
