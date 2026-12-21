import type { Editor } from '@tiptap/core'
import { useEditorState } from '@tiptap/react'
import { BubbleMenu } from '@tiptap/react/menus'
import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  Bold,
  ChevronDown,
  Code,
  FilePlus2,
  Italic,
  Layers3,
  Lightbulb,
  Link2,
  Quote,
  SpellCheck2,
  Strikethrough,
  Waypoints,
} from 'lucide-react'
import { Ink } from '../ai/Ink'
import type { Task } from '../ai/tasks'
import { IconButton, mod } from '../ui'
import './formatting.css'

type Props = {
  editor: Editor
  connect: () => void
  editLink: () => void
  ask?: (task?: Task) => void
  clip?: () => void
}
const marks = [
  { key: 'bold', icon: Bold, label: 'Bold' },
  { key: 'italic', icon: Italic, label: 'Italic' },
  { key: 'strike', icon: Strikethrough, label: 'Strikethrough' },
  { key: 'code', icon: Code, label: 'Inline code' },
] as const
const tasks = [
  ['grammar', 'Fix grammar', SpellCheck2],
  ['scan', 'Find connections', Waypoints],
  ['create', 'Create a note', FilePlus2],
  ['flashcards', 'Make flashcards', Layers3],
  ['quiz', 'Generate a quiz', Lightbulb],
] as const

export function Formatting({ editor, connect, editLink, ask, clip }: Props) {
  const [expanded, expand] = useState(false)
  const tools = useRef<HTMLDivElement>(null)
  const keyboard = useRef(false)
  const hide = useCallback(() => expand(false), [])
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const { selection, doc } = e.state
      if (selection.empty) return undefined
      return {
        marks: marks.map((m) => e.isActive(m.key)),
        link: e.isActive('link'),
        length: expanded
          ? doc.textBetween(selection.from, selection.to, ' ').trim().split(/\s+/).filter(Boolean)
              .length
          : 0,
      }
    },
  })
  useLayoutEffect(() => {
    const root = editor.view.dom
    const shortcut = (event: KeyboardEvent) => {
      if (!ask || editor.state.selection.empty || event.isComposing || event.defaultPrevented)
        return
      if (event.altKey && !event.ctrlKey && !event.metaKey && event.key === 'ArrowDown') {
        event.preventDefault()
        keyboard.current = true
        expand(true)
      }
    }
    root.addEventListener('keydown', shortcut, true)
    return () => root.removeEventListener('keydown', shortcut, true)
  }, [editor, ask])
  useLayoutEffect(() => {
    if (!tools.current || editor.isDestroyed) return
    const area = tools.current
    const fix = () => {
      if (!editor.isDestroyed && !editor.state.selection.empty)
        editor.view.dispatch(editor.state.tr.setMeta('selectionTools', 'updatePosition'))
    }
    fix()
    if (!expanded) return
    const entries = Array.from(area.querySelectorAll<HTMLButtonElement>('[role=menuitem]'))
    const key = (e: KeyboardEvent) => {
      if (e.isComposing) return
      if (['ArrowDown', 'ArrowUp', 'Home', 'End', 'Escape'].includes(e.key)) {
        e.preventDefault()
        e.stopPropagation()
        if (e.key === 'Escape') {
          expand(false)
          editor.view.focus()
          return
        }
        const current = entries.indexOf(document.activeElement as HTMLButtonElement)
        entries[
          e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? entries.length - 1
              : (current + (e.key === 'ArrowDown' ? 1 : -1) + entries.length) % entries.length
        ]?.focus({ preventScroll: true })
      }
    }
    const frame = requestAnimationFrame(() => {
      if (keyboard.current) entries[0]?.focus({ preventScroll: true })
    })
    const outside = (e: Event) => {
      if (!area.contains(e.target as Node)) expand(false)
    }
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('keydown', key, true)
    return () => {
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('keydown', key, true)
      cancelAnimationFrame(frame)
    }
  }, [expanded, editor])
  const [scroll, setScroll] = useState<HTMLElement | null>(null)
  useLayoutEffect(() => {
    setScroll(editor.view.dom.closest<HTMLElement>('.document-scroll'))
  }, [editor])
  return (
    <BubbleMenu
      editor={editor}
      appendTo={() => document.body}
      pluginKey="selectionTools"
      role="region"
      aria-label="Format selected text"
      options={{
        placement: 'top',
        strategy: 'fixed',
        offset: 8,
        shift: { padding: 8, crossAxis: true },
        flip: { padding: 8 },
        onHide: hide,
        scrollTarget: scroll ?? window,
      }}
      className="format-menu"
      updateDelay={40}
    >
      <div
        ref={tools}
        className={expanded ? 'format-choices' : 'format-bar'}
        onMouseDown={(e) => e.preventDefault()}
        role="group"
        aria-label="Selection tools"
      >
        {expanded && ask ? (
          <>
            <div className="format-heading">
              <IconButton
                label="Back to formatting"
                icon={ArrowLeft}
                onClick={() => {
                  hide()
                  editor.view.focus()
                }}
              />
              <span>Selection</span>
              <small>
                {state?.length} {state?.length === 1 ? 'word' : 'words'}
              </small>
            </div>
            <div role="menu" aria-label="AI actions">
              {tasks.map(([task, label, Icon]) => (
                <button
                  key={task}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    hide()
                    ask(task)
                  }}
                >
                  <Icon size={16} />
                  {label}
                </button>
              ))}
            </div>
            <p>
              <Ink />
              Review before sending
            </p>
          </>
        ) : (
          <>
            {ask && (
              <>
                <button
                  className="format-ask"
                  aria-label="Ask AI about selection"
                  title={'Ask AI about selection · ' + mod + 'J'}
                  onClick={() => ask()}
                >
                  <Ink />
                  Ask AI
                </button>
                <IconButton
                  className="format-expand"
                  icon={ChevronDown}
                  size={14}
                  label="AI actions for selection"
                  aria-haspopup="menu"
                  aria-keyshortcuts="Alt+ArrowDown"
                  onClick={(e) => {
                    keyboard.current = e.detail === 0
                    expand(true)
                  }}
                />
                <i />
              </>
            )}
            {marks.map(({ key, label, icon }, i) => (
              <IconButton
                key={key}
                icon={icon}
                label={label}
                aria-pressed={!!state?.marks[i]}
                onClick={() => editor.chain().focus().toggleMark(key).run()}
              />
            ))}
            <i />
            {clip && (
              <IconButton
                icon={Quote}
                label="Save passage as note"
                title={'Save passage as note · ' + mod + 'Alt+H'}
                onClick={clip}
              />
            )}
            <IconButton icon={Waypoints} label="Link selection to note" onClick={connect} />
            <IconButton
              icon={Link2}
              label="Edit link"
              aria-pressed={!!state?.link}
              onClick={editLink}
            />
          </>
        )}
      </div>
    </BubbleMenu>
  )
}
