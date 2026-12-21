import { useId, useLayoutEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { autoUpdate, type VirtualElement } from '@floating-ui/dom'
import { CornerDownLeft, Search, Star } from 'lucide-react'
import type { Editor } from '@tiptap/core'
import type { Node as PMNode } from '@tiptap/pm/model'
import { Ink } from '../ai/Ink'
import { Artwork } from '../workspace/Covers'
import { Sample } from './Sample'
import type { Command } from './commands'
import './insert.css'

export type Suggestion = {
  from: number
  to: number
  kind: 'block' | 'note'
  query: string
  // The plus is anchored to a block boundary. It never writes a slash.
  after?: PMNode
}
export function isGrid(item: Suggestion) {
  return item.kind === 'block' && !item.query.trim()
}

type Props = {
  editor: Editor
  popup: Suggestion
  options: Command[]
  index: number
  move: (i: number) => void
  apply: (command: Command) => void
  filter: (query: string) => void
  keys: (e: KeyboardEvent) => boolean
  close: () => void
}
export function InsertMenu({
  editor,
  popup,
  options,
  index,
  move,
  apply,
  keys,
  filter,
  close,
}: Props) {
  const id = useId()
  const ref = useRef<HTMLDivElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const grid = isGrid(popup)
  const note = popup.kind === 'note'
  const selected = options[index]
  const { from, to, after } = popup
  const role = grid ? 'grid' : 'listbox'
  const active = selected ? id + '-' + index : undefined
  useLayoutEffect(() => {
    const menu = ref.current
    if (!menu) return
    const element = editor.view.dom
    const onOutside = (e: Event) => {
      if (!menu.contains(e.target as Node)) close()
    }
    document.addEventListener('pointerdown', onOutside, true)
    return () => {
      document.removeEventListener('pointerdown', onOutside, true)
      element.removeAttribute('aria-controls')
      element.removeAttribute('aria-autocomplete')
      element.removeAttribute('aria-activedescendant')
      element.removeAttribute('aria-haspopup')
    }
  }, [editor, after, close])
  useLayoutEffect(() => {
    const input = search.current ?? editor.view.dom
    input.setAttribute('aria-controls', id)
    input.setAttribute('aria-autocomplete', 'list')
    input.setAttribute('aria-haspopup', role)
    if (active) input.setAttribute('aria-activedescendant', active)
    else input.removeAttribute('aria-activedescendant')
    const chosen = ref.current?.querySelector<HTMLElement>('.chosen')
    const clip = chosen?.closest<HTMLElement>('.insert-options')
    if (!clip || !chosen) return
    const area = clip.getBoundingClientRect(),
      box = chosen.getBoundingClientRect()
    if (box.top < area.top) clip.scrollTop += box.top - area.top - 4
    else if (box.bottom > area.bottom) clip.scrollTop += box.bottom - area.bottom + 4
  }, [editor, active, id, role, after, options.length])
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const anchor: VirtualElement = {
      contextElement: editor.view.dom,
      getBoundingClientRect() {
        const view = editor.view
        const block = after && from < view.state.doc.content.size && view.nodeDOM(from)
        if (block instanceof Element) {
          const b = block.getBoundingClientRect()
          return new DOMRect(b.left, b.top, 1, Math.min(b.height, 26))
        }
        const pos = view.coordsAtPos(Math.min(to, view.state.doc.content.size))
        const beginning = view.coordsAtPos(Math.min(from, view.state.doc.content.size))
        return new DOMRect(
          Math.abs(pos.top - beginning.top) < 4 ? beginning.left : pos.left,
          pos.top,
          1,
          pos.bottom - pos.top,
        )
      },
    }
    function align() {
      if (!el || editor.isDestroyed) return
      const rect = anchor.getBoundingClientRect()
      const viewport = window.visualViewport
      const {
        offsetTop: top,
        offsetLeft: left,
        width,
        height,
      } = viewport ?? {
        offsetTop: 0,
        offsetLeft: 0,
        width: window.innerWidth,
        height: window.innerHeight,
      }
      const above = rect.top - top - 16
      const below = top + height - rect.bottom - 16
      const cap = after ? 372 : 326
      const desired = grid
        ? cap
        : Math.min(cap, (after ? 50 : note ? 36 : 14) + options.length * 51)
      const up = below < desired && above > below
      const limit = Math.max(68, Math.floor(up ? above : below))
      const maxWidth = Math.floor(width - 16)
      el.dataset.compact = String(limit < (after ? 284 : 230))
      el.style.maxWidth = maxWidth + 'px'
      el.style.maxHeight = Math.min(cap, limit) + 'px'
      const x = Math.max(left + 8, Math.min(rect.left - 12, left + width - el.offsetWidth - 8))
      const y = up ? rect.top - 8 - el.offsetHeight : rect.bottom + 8
      el.style.left = Math.round(x) + 'px'
      el.style.top =
        Math.round(Math.max(top + 8, Math.min(top + height - el.offsetHeight - 8, y))) + 'px'
      el.style.visibility =
        rect.top > top + height + 40 || rect.bottom < top - 40 ? 'hidden' : 'visible'
      el.dataset.side = up ? 'above' : 'below'
    }
    return autoUpdate(anchor, el, align)
  }, [editor, from, to, after, grid, options.length, note])
  useLayoutEffect(() => {
    // Browsers refuse to focus an input until its popup has a visible position.
    if (after) search.current?.focus({ preventScroll: true })
  }, [after])
  function tile(cmd: Command, i: number) {
    const { label, icon: Icon, short, hint, target } = cmd
    const chosen = index === i
    return (
      <button
        id={id + '-' + i}
        key={target?.id ?? label}
        type="button"
        role={grid ? 'gridcell' : 'option'}
        tabIndex={-1}
        aria-description={grid ? hint : undefined}
        aria-selected={chosen}
        className={chosen ? 'chosen' : ''}
        onPointerMove={(e) => {
          if (e.pointerType === 'mouse' && !chosen) move(i)
        }}
        onClick={() => apply(cmd)}
      >
        <span className={'insert-mark' + (target?.cover ? ' with-art' : '')}>
          {target?.cover ? (
            <Artwork id={target.cover} thumb y={target.coverY} />
          ) : label === 'Ask AI' && !note ? (
            <Ink />
          ) : (
            <Icon size={grid ? 19 : 17} />
          )}
        </span>
        {grid ? (
          <span>{short ?? label}</span>
        ) : (
          <>
            <span className="insert-title">
              <strong>{label}</strong>
              {hint && <small>{hint}</small>}
            </span>
            {target?.favorite && <Star aria-hidden="true" size={12} />}
            {chosen && <CornerDownLeft aria-hidden="true" size={13} />}
          </>
        )}
      </button>
    )
  }
  return createPortal(
    <div
      ref={ref}
      role="region"
      aria-label={note ? 'Suggested notes' : 'Block choices'}
      className={'suggestions ' + (grid ? 'block-grid' : note ? 'note-list' : 'block-list')}
      onMouseDown={(e) => {
        if (e.target !== search.current) e.preventDefault()
      }}
    >
      {after && (
        <label className="insert-filter">
          <Search size={15} />
          <input
            ref={search}
            type="text"
            aria-label="Find a block"
            autoComplete="off"
            placeholder="Find a block"
            value={popup.query}
            onKeyDown={(e) => {
              if (keys(e.nativeEvent)) e.preventDefault()
            }}
            onBlur={close}
            onChange={(e) => filter(e.target.value)}
          />
        </label>
      )}
      {grid && selected && (
        <div className="insert-proof" aria-hidden="true">
          <Sample label={selected.label} />
          <span>
            <strong>{selected.label}</strong>
            <small>{selected.hint}</small>
          </span>
          <CornerDownLeft size={14} />
        </div>
      )}
      {note && <div className="insert-caption">Link to a note</div>}
      {options.length === 0 && (
        <p role="status">
          {note ? 'Type the name of a note to link.' : 'No matching blocks. Try “list” or “table”.'}
        </p>
      )}
      <div
        className="insert-options"
        id={id}
        role={role}
        aria-label={note ? 'Link to a note' : 'Insert block'}
      >
        {grid
          ? Array.from({ length: Math.ceil(options.length / 4) }, (_, row) => (
              <div role="row" key={row}>
                {options.slice(row * 4, row * 4 + 4).map((cmd, col) => tile(cmd, row * 4 + col))}
              </div>
            ))
          : options.map(tile)}
      </div>
    </div>,
    document.body,
  )
}
