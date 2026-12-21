import type { Editor } from '@tiptap/core'
import type { Node as PMNode } from '@tiptap/pm/model'
import { useEditorState } from '@tiptap/react'
import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { autoUpdate, computePosition, flip, offset, shift } from '@floating-ui/dom'
import {
  AlignLeft,
  AlignCenter,
  AlignRight,
  ChevronDown,
  Columns2,
  Rows2,
  Table2,
  Plus,
  Trash2,
  X,
} from 'lucide-react'
import { IconButton } from '../ui'
import './tables.css'

type Selection = { at: number; table: PMNode; row: number; column: number; align: string | null }
type Change = 'row' | 'column' | 'table'
type Confirmation = { kind: Change; target: Selection }
function selection(editor: Editor): Selection | undefined {
  const { $from } = editor.state.selection
  for (let d = $from.depth; d > 0; d--) {
    const table = $from.node(d)
    if (table.type.name !== 'table' || $from.depth < d + 2) continue
    const row = $from.index(d),
      column = $from.index(d + 1)
    const cell = table.maybeChild(row)?.maybeChild(column)
    if (cell) return { at: $from.before(d), table, row, column, align: cell.attrs.align }
  }
}
function columnName(col: number) {
  let name = ''
  for (let i = col + 1; i > 0; i = Math.floor((i - 1) / 26))
    name = String.fromCharCode(((i - 1) % 26) + 65) + name
  return name
}
// A Markdown alignment belongs to the whole column, across header and body.
function alignColumn(editor: Editor, active: Selection, align: string) {
  const { at, table, column } = active
  const tr = editor.state.tr
  let valid = true
  table.forEach((row, offset) => {
    if (!row.maybeChild(column)) valid = false
    row.forEach((cell, start, i) => {
      if (cell.attrs.rowspan !== 1 || cell.attrs.colspan !== 1) valid = false
      if (i === column)
        tr.setNodeMarkup(at + offset + start + 2, undefined, { ...cell.attrs, align })
    })
  })
  if (valid) editor.view.dispatch(tr)
  editor.view.focus()
}
function MiniTable({ active, remove }: { active: Selection; remove?: Change }) {
  const { table, row, column } = active
  const rows = Math.min(5, table.childCount)
  const cols = Math.min(6, table.child(0).childCount)
  const y = Math.min(row, rows - 1)
  const x = Math.min(column, cols - 1)
  return (
    <svg className="table-sample" viewBox="0 0 52 38" aria-hidden="true">
      {Array.from({ length: rows * cols }, (_, i) => {
        const a = i % cols,
          b = Math.floor(i / cols)
        const mark =
          remove === 'table' || (remove === 'row' && b === y) || (remove === 'column' && a === x)
        return (
          <rect
            key={i}
            x={2 + (a * 48) / cols}
            y={2 + (b * 34) / rows}
            width={48 / cols - 1.6}
            height={34 / rows - 1.6}
            rx="1.25"
            fill={
              mark
                ? 'var(--danger)'
                : x === a && y === b
                  ? 'var(--accent)'
                  : b === 0
                    ? 'var(--faint)'
                    : 'var(--border)'
            }
          />
        )
      })}
    </svg>
  )
}

export function TableTools({ editor }: { editor: Editor }) {
  // Only re-render the controls as the selected cell or table shape changes.
  useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const t = selection(e)
      return t
        ? [t.at, t.row, t.column, t.table.childCount, t.table.child(0).childCount, t.align].join(
            ':',
          )
        : ''
    },
  })
  const current = selection(editor)
  const host = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const [open, show] = useState(false)
  const keyboard = useRef(false)
  const [confirm, review] = useState<Confirmation>()
  const dismiss = useCallback(() => {
    show(false)
    review(undefined)
  }, [])
  const { at, row, column } = current ?? {}
  const [, invalidate] = useState(0)
  useLayoutEffect(() => {
    if (!confirm) return
    const changed = () => invalidate((value) => value + 1)
    editor.on('update', changed)
    return () => {
      editor.off('update', changed)
    }
  }, [confirm, editor])
  useLayoutEffect(() => {
    if (at === undefined || row === undefined || column === undefined || !host.current) return
    const wrapper = editor.view.nodeDOM(at)
    const region = host.current
    const container = region.offsetParent
    if (!(wrapper instanceof HTMLElement) || !(container instanceof HTMLElement)) return
    const cell = wrapper.querySelector('table')?.rows[row]?.cells[column]
    if (cell) {
      const viewport = wrapper.getBoundingClientRect()
      const box = cell.getBoundingClientRect()
      if (box.left < viewport.left) wrapper.scrollLeft -= viewport.left - box.left
      if (box.right > viewport.right) wrapper.scrollLeft += box.right - viewport.right
    }
    const position = () => {
      const rect = wrapper.getBoundingClientRect()
      if (cell) {
        const box = cell.getBoundingClientRect()
        const x = Math.max(0, box.left - rect.left)
        const width = Math.max(0, Math.min(rect.right, box.right) - rect.left - x)
        region.style.setProperty('--cell-x', x + 'px')
        region.style.setProperty('--cell-y', box.top - rect.top + 'px')
        region.style.setProperty('--cell-w', width + 'px')
        region.style.setProperty('--cell-h', box.height + 'px')
      }
      const root = container.getBoundingClientRect()
      Object.assign(region.style, {
        top: rect.top - root.top + 'px',
        left: rect.left - root.left + 'px',
        width: rect.width + 'px',
        height: rect.height + 'px',
      })
    }
    const resize = new ResizeObserver(position)
    resize.observe(wrapper)
    resize.observe(container)
    position()
    wrapper.addEventListener('scroll', position, { passive: true })
    return () => {
      resize.disconnect()
      wrapper.removeEventListener('scroll', position)
    }
  }, [at, row, column, editor])
  useLayoutEffect(() => {
    if (at === undefined) return
    const root = editor.view.dom
    const down = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing) return
      if (
        editor.state.selection.empty &&
        e.altKey &&
        e.key === 'ArrowDown' &&
        !e.ctrlKey &&
        !e.metaKey &&
        !document.querySelector('.suggestions')
      ) {
        e.preventDefault()
        keyboard.current = true
        show(true)
      }
    }
    root.addEventListener('keydown', down, true)
    return () => root.removeEventListener('keydown', down, true)
  }, [editor, at])
  useLayoutEffect(() => {
    if (!open || !trigger.current || !panel.current) return
    const button = trigger.current
    const list = panel.current
    let alive = true
    const stop = autoUpdate(button, list, () => {
      void computePosition(button, list, {
        strategy: 'fixed',
        placement:
          button.getBoundingClientRect().left > list.offsetWidth + 20 ? 'left-start' : 'top-start',
        middleware: [
          offset(6),
          flip({ padding: 8, fallbackPlacements: ['top-start', 'bottom-start'] }),
          shift({ padding: 8, crossAxis: true }),
        ],
      }).then((pos) => {
        if (!alive) return
        Object.assign(list.style, { left: pos.x + 'px', top: pos.y + 'px', visibility: 'visible' })
      })
    })
    const outside = (e: Event) => {
      if (!list.contains(e.target as Node) && !button.contains(e.target as Node)) dismiss()
    }
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        dismiss()
        editor.view.focus()
      }
    }
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('focusin', outside, true)
    document.addEventListener('keydown', esc, true)
    const frame = requestAnimationFrame(() => {
      const target = keyboard.current ? list.querySelector<HTMLElement>('[data-start]') : list
      target?.focus({ preventScroll: true })
    })
    return () => {
      alive = false
      cancelAnimationFrame(frame)
      stop()
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('focusin', outside, true)
      document.removeEventListener('keydown', esc, true)
    }
  }, [open, editor, dismiss, confirm])
  if (!current) return null
  const { table } = current
  const rows = table.childCount,
    cols = table.child(0).childCount
  const name = columnName(current.column)
  const position = name + (current.row + 1)
  const removal =
    confirm?.kind === 'row'
      ? 'row ' + (current.row + 1)
      : confirm?.kind === 'column'
        ? 'column ' + name
        : 'the table'
  const stale =
    confirm &&
    (selection(editor)?.table !== confirm.target.table ||
      current.row !== confirm.target.row ||
      current.column !== confirm.target.column)
  function change(action: (e: Editor) => void) {
    if (editor.isDestroyed) return
    dismiss()
    editor.view.focus()
    action(editor)
  }
  function remove() {
    const actual = selection(editor)
    if (
      !confirm ||
      !actual ||
      actual.table !== confirm.target.table ||
      actual.column !== confirm.target.column ||
      actual.row !== confirm.target.row
    )
      return
    change((e) =>
      confirm.kind === 'row'
        ? e.commands.deleteRow()
        : confirm.kind === 'column'
          ? e.commands.deleteColumn()
          : e.commands.deleteTable(),
    )
  }
  return (
    <div ref={host} className={'table-rail' + (open ? ' showing' : '')}>
      <div
        className="table-actions"
        role="group"
        aria-label="Table controls"
        onPointerDown={(e) => {
          if (e.pointerType === 'mouse') e.preventDefault()
        }}
      >
        <button
          ref={trigger}
          className="table-address"
          aria-label={'Table options, cell ' + position}
          aria-expanded={open}
          aria-haspopup="dialog"
          aria-keyshortcuts="Alt+ArrowDown"
          title="Table options · Alt+↓"
          onClick={(event) => {
            keyboard.current = event.detail === 0
            if (open) dismiss()
            else show(true)
          }}
        >
          <Table2 size={15} />
          <span key={position}>{position}</span>
          <ChevronDown size={12} />
        </button>
        <div />
        <button aria-label="Add row below" onClick={() => change((e) => e.commands.addRowAfter())}>
          <Plus size={14} />
          Row
        </button>
        <button
          aria-label="Add column to the right"
          onClick={() => change((e) => e.commands.addColumnAfter())}
        >
          <Plus size={14} />
          Column
        </button>
      </div>
      {open &&
        createPortal(
          <div
            className="table-settings"
            ref={panel}
            role="dialog"
            tabIndex={-1}
            aria-label="Table options"
          >
            <div className="table-settings-title">
              <MiniTable active={current} remove={confirm?.kind} />
              <span>
                <strong>{confirm ? 'Remove ' + removal + '?' : 'Cell ' + position}</strong>
                <small>
                  {rows} {rows === 1 ? 'row' : 'rows'} · {cols} {cols === 1 ? 'column' : 'columns'}
                </small>
              </span>
              <IconButton
                icon={X}
                size={15}
                label="Close table options"
                onClick={() => change(() => {})}
              />
            </div>
            {confirm ? (
              <div className="table-confirm">
                <p>
                  {stale
                    ? 'This table has changed. Check the cells and try again.'
                    : 'This also removes the contents. You can undo this edit.'}
                </p>
                <button data-start onClick={() => review(undefined)}>
                  Cancel
                </button>
                <button disabled={!!stale} className="danger" onClick={remove}>
                  Remove
                </button>
              </div>
            ) : (
              <>
                <div className="table-align">
                  <span>Column {name}</span>
                  {(
                    [
                      ['left', AlignLeft],
                      ['center', AlignCenter],
                      ['right', AlignRight],
                    ] as const
                  ).map(([value, Icon], i) => (
                    <button
                      key={value}
                      className="icon-button"
                      data-start={i === 0 ? true : undefined}
                      aria-pressed={(current.align ?? 'left') === value}
                      aria-label={'Align column ' + value}
                      title={'Align ' + value}
                      onClick={() => change((e) => alignColumn(e, current, value))}
                    >
                      <Icon size={16} />
                    </button>
                  ))}
                </div>
                <div className="table-settings-list">
                  <button
                    disabled={current.row === 0}
                    onClick={() => change((e) => e.commands.addRowBefore())}
                  >
                    <Rows2 size={15} />
                    Add row above
                  </button>
                  <button onClick={() => change((e) => e.commands.addColumnBefore())}>
                    <Columns2 size={15} />
                    Add column to the left
                  </button>
                  <hr />
                  <button
                    disabled={!current.row}
                    onClick={() => review({ kind: 'row', target: current })}
                  >
                    <Rows2 size={15} />
                    Remove row {current.row + 1}
                  </button>
                  <button
                    disabled={cols <= 1}
                    onClick={() => review({ kind: 'column', target: current })}
                  >
                    <Columns2 size={15} />
                    Remove column {name}
                  </button>
                  <button
                    className="danger"
                    onClick={() => review({ kind: 'table', target: current })}
                  >
                    <Trash2 size={15} />
                    Remove table
                  </button>
                </div>
              </>
            )}
          </div>,
          document.body,
        )}
    </div>
  )
}
