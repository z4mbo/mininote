import { TableTools } from './TableTools'
import { usePeek } from './Peek'
import { internalLink, withinWiki } from './wiki'
import { Pictures, type Photo } from './Pictures'
import { imageInput, insertImages, type InsertImage } from './insertImage'
import {
  useEffect,
  useCallback,
  useMemo,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { InsertMenu, isGrid, type Suggestion } from './InsertMenu'
import { blockChoices, localChoices, navigateOptions } from './choices'
import type { AnyExtension, Content } from '@tiptap/core'
import { Selection } from '@tiptap/pm/state'
import { EditorContent, useEditor, type Editor } from '@tiptap/react'
import { Formatting } from './Formatting'
import type { Task } from '../ai/tasks'
import {
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  FileText,
  ImagePlus,
  GripVertical,
  Plus,
  Sigma,
  Sparkles,
  Trash2,
  Unlink,
} from 'lucide-react'
import { Action, Dialog, IconButton, Popover, external } from '../ui'
import { EquationDialog, type Equation } from './Equation'
import { commands, relocate, type Command } from './commands'
import { sourceWriter } from './preserve'
import { editorExtensions, unpack } from './extensions'
import type { Note } from '../core/model'
import { title, dirname, isTex } from '../core/paths'
import { LinkSelection, linkChoice, type MarkedText } from './LinkSelection'
import './editor.css'

type Props = {
  text: string
  notes: Note[]
  source?: Note
  askPair?: (target: Note) => void
  onEdit: (text: string) => void
  follow: (name: string, kind?: 'wiki' | 'md') => void
  error: (e: unknown) => void
  onReady?: (editor: Editor | null) => void
  askAI?: (task?: Task) => void
  clip?: () => void
  storeImage?: InsertImage
  readImage?: (path: string) => Promise<Blob | undefined>
  shared?: { content: Content; extensions: AnyExtension[] }
  hint?: boolean
}
type Position = { index: number; top: number }

function suggestion(editor: Editor): Suggestion | null {
  const { selection } = editor.state
  if (!selection.empty || selection.$from.parent.type.spec.code) return null
  const { $from, from } = selection
  const start = $from.parent.textBetween(0, $from.parentOffset, '', '\ufffc')
  const block = /^\/([\p{L}\d -]{0,28})$/u.exec(start)
  const link = /\[\[([^\[\]\n]{0,90})$/.exec(start)
  if (link && withinWiki(editor.state)) return null
  const match = block ?? link
  if (!match) return null
  return {
    from: from - match[0].length,
    to: from,
    kind: block ? 'block' : 'note',
    query: match[1],
  }
}

function blockRange(editor: Editor, index: number) {
  const node = editor.state.doc.maybeChild(index)
  if (!node) return null
  let from = 0
  for (let i = 0; i < index; i++) from += editor.state.doc.child(i).nodeSize
  return { node, from, to: from + node.nodeSize }
}

export function Blocks({
  text,
  notes,
  source,
  askPair,
  onEdit,
  follow,
  error,
  onReady,
  askAI,
  clip,
  readImage,
  storeImage,
  hint = true,
  shared,
}: Props) {
  const picker = useRef<HTMLInputElement>(null)
  const [original] = useState(text)
  const [initial] = useState(() => unpack(original))
  const write = useRef<(md: string) => string>(initial.serialize)
  const [popup, setPopup] = useState<Suggestion | null>(null)
  const [index, setIndex] = useState(0)
  const [position, setPosition] = useState<Position | null>(null)
  const [actions, setActions] = useState(false)
  const [linking, linkText] = useState<MarkedText>()
  const [image, view] = useState<Photo>()
  const [equation, setEquation] = useState<Equation | null>(null)
  const [url, setUrl] = useState<string | null>(null)
  const [inTable, setInTable] = useState(false)
  const [drop, setDrop] = useState<number | null>(null)
  const [linkError, setLinkError] = useState('')
  const wrapper = useRef<HTMLDivElement>(null)
  const keyHandler = useRef<(e: KeyboardEvent) => boolean>(() => false)
  const menu = useRef(false)
  menu.current = !!popup
  const pressed = useRef<ReturnType<typeof internalLink>>(undefined)
  const drag = useRef<{ index: number; before: number; origin: number; active: boolean } | null>(
    null,
  )
  const latest = useRef({ onEdit, follow, error, storeImage, readImage })
  latest.current = { onEdit, follow, error, storeImage, readImage }
  function updateMenu(editor: Editor) {
    const value = suggestion(editor)
    setPopup(value)
    setIndex(0)
    setInTable(editor.isActive('table'))
  }

  const editor = useEditor({
    extensions: [
      ...editorExtensions(setEquation, {
        read: readImage ? (path) => latest.current.readImage!(path) : undefined,
        view: (src, pos) => view({ src, pos }),
      }),
      ...(storeImage
        ? [
            imageInput(
              (file) => latest.current.storeImage!(file),
              (e) => latest.current.error(e),
            ),
          ]
        : []),
      ...(shared?.extensions ?? []),
    ],
    ...(shared
      ? { content: shared.content }
      : { content: initial.content, contentType: 'markdown' as const }),
    editorProps: {
      attributes: {
        'aria-label': 'Note body',
        role: 'textbox',
        'aria-multiline': 'true',
        spellcheck: 'true',
        class: 'prose',
      },
      handleKeyDown: (_, event) => keyHandler.current(event),
      handleDOMEvents: {
        // ProseMirror takes every Escape. With nothing left to close here, the
        // key belongs to the workspace.
        keydown: ({ state }, event) =>
          event.key === 'Escape' && !event.isComposing && state.selection.empty && !menu.current,
        mousedown: (_, event) => {
          // Focusing a wiki alias reveals its path and can move the label
          // away from the mouse before mouseup. Keep the original target.
          // ProseMirror still distinguishes a click from a selection drag.
          pressed.current = event.button === 0 ? internalLink(event.target as Element) : undefined
          return false
        },
      },
      handleClick: (_, __, event) => {
        const element = event.target as HTMLElement
        const internal = pressed.current ?? internalLink(element)
        pressed.current = undefined
        if (internal) {
          event.preventDefault()
          latest.current.follow(internal.value, internal.kind)
          return true
        }
        const anchor = element.closest('a')
        if (anchor) {
          event.preventDefault()
          void external(anchor.href).catch(latest.current.error)
          return true
        }
        return false
      },
    },
    onUpdate: ({ editor }) => {
      if (!shared) latest.current.onEdit(write.current(editor.getMarkdown()))
      if (editor.isFocused) updateMenu(editor)
    },
    onSelectionUpdate: ({ editor }) => {
      updateMenu(editor)
      setActions(false)
    },
    onBlur: () => setPopup((old) => (old?.after ? old : null)),
    shouldRerenderOnTransaction: false,
  })
  useLayoutEffect(() => {
    if (editor && !shared) write.current = sourceWriter(editor, original)
  }, [editor, original])
  useEffect(() => {
    onReady?.(editor)
    return () => onReady?.(null)
  }, [editor, onReady])
  const peek = usePeek({ editor, source, notes, open: follow, ask: askPair })
  const closeMenu = useCallback(() => setPopup(null), [])
  const query = popup?.query ?? ''
  const noteOptions = useMemo(
    () => (popup?.kind === 'note' ? localChoices(notes, query, source) : []),
    [notes, query, popup?.kind, source],
  )
  if (!editor) return null
  const matches: Command[] = []
  if (popup?.kind === 'note') {
    for (const n of noteOptions) {
      const directory = dirname(n.path)
      matches.push({
        icon: FileText,
        label: title(n.path),
        aliases: '',
        target: n,
        hint: [directory.replaceAll('/', ' / '), isTex(n.path) ? 'LaTeX' : '']
          .filter(Boolean)
          .join(' · '),
        action: (ed) =>
          ed
            .chain()
            .focus()
            .insertContent({ type: 'text', text: linkChoice(notes, n, source) })
            .run(),
      })
    }
    const value = query.trim()
    if (value && !matches.length) {
      matches.push({
        icon: Plus,
        label: value,
        hint: 'Create when opened',
        aliases: '',
        action: (ed) =>
          ed
            .chain()
            .focus()
            .insertContent({ type: 'text', text: '[[' + value + ']]' })
            .run(),
      })
    }
  } else if (popup) {
    const extras: Command[] = [
      ...(storeImage
        ? [
            {
              icon: ImagePlus,
              label: 'Image',
              aliases: 'photo picture upload attachment paste immagine foto',
              hint: 'Save a picture in the vault',
              action: () => picker.current?.click(),
            },
          ]
        : []),
      {
        icon: Sigma,
        label: 'Equation',
        aliases: 'math latex tex formula equazione',
        hint: 'Typeset a LaTeX expression',
        action: () => setEquation({ latex: '', display: true }),
      },
      ...(askAI
        ? [
            {
              icon: Sparkles,
              label: 'Ask AI',
              aliases: 'assistant generate grammar chiedi scrivi',
              hint: 'Write, connect or study',
              action: () => askAI(),
            },
          ]
        : []),
    ]
    matches.push(...blockChoices([...commands, ...extras], query))
  }
  const current = Math.min(index, Math.max(0, matches.length - 1))
  function apply(command: Command) {
    if (!editor || !popup || editor.isDestroyed) return
    setPopup(null)
    if (popup.after) {
      if (
        popup.from >= editor.state.doc.content.size ||
        editor.state.doc.nodeAt(popup.from) !== popup.after
      )
        return
      // TipTap's focus command runs on the next animation frame. A fast
      // typist can already be in the first word by then.
      editor.view.focus()
      if (command.label === 'Ask AI') {
        command.action(editor)
        return
      }
      if (
        !editor
          .chain()
          .insertContentAt(popup.to, { type: 'paragraph' })
          .setTextSelection(popup.to + 1)
          .run()
      )
        return
    } else {
      const check = suggestion(editor)
      if (
        !check ||
        check.from !== popup.from ||
        check.to !== popup.to ||
        check.kind !== popup.kind ||
        check.query !== popup.query
      )
        return
      editor.chain().focus().deleteRange({ from: popup.from, to: popup.to }).run()
    }
    command.action(editor)
  }

  function connect() {
    if (!editor) return
    const { from, to, $from, $to } = editor.state.selection
    if (!$from.sameParent($to)) return
    const value = editor.state.doc.textBetween(from, to, '', '\ufffc')
    if (/[\[\]\n\ufffc]/.test(value) || $from.parent.type.spec.code) return
    if (source && value.trim()) {
      const { doc } = editor.state
      if (
        withinWiki(editor.state) ||
        doc.rangeHasMark(from, to, editor.schema.marks.code) ||
        doc.rangeHasMark(from, to, editor.schema.marks.link)
      ) {
        error(new Error('Choose a phrase outside code or an existing link.'))
        return
      }
      // A single Markdown alias cannot represent a phrase whose formatting
      // changes in the middle. Preserve the existing text in that case.
      if (doc.slice(from, to).content.childCount > 1) {
        error(new Error('Choose a phrase with the same formatting throughout.'))
        return
      }
      setPopup(null)
      linkText({ from, to, value, doc })
      return
    }
    editor
      .chain()
      .focus()
      .insertContent({ type: 'text', text: value ? '[[' + value + ']]' : '[[' })
      .run()
    updateMenu(editor)
  }
  keyHandler.current = (e) => {
    if (peek.shortcut(e)) return true
    if (!e.isComposing && (e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'k') {
      connect()
      return true
    }
    if (!e.isComposing && (e.ctrlKey || e.metaKey) && e.key === '/') {
      setEquation({ latex: '', display: false })
      return true
    }
    if (
      e.key === 'Enter' &&
      editor.state.selection.empty &&
      !editor.state.selection.$from.parent.type.spec.code &&
      editor.state.selection.$from.parent.textContent === '$$'
    ) {
      editor
        .chain()
        .deleteRange({
          from: editor.state.selection.$from.start(),
          to: editor.state.selection.$from.end(),
        })
        .run()
      setEquation({ latex: '', display: true })
      return true
    }
    if (e.key === 'Escape' && !popup && !e.isComposing) {
      // Put the selection tools away first.
      const { tr, selection } = editor.state
      editor.view.dispatch(tr.setSelection(Selection.near(selection.$to)))
      return true
    }
    if (!popup || e.isComposing) return false
    if (e.key === 'Escape') {
      setPopup(null)
      if (popup.after) editor.view.focus()
      return true
    }
    if (e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return false
    const next = navigateOptions(e.key, current, matches.length, isGrid(popup))
    if (next !== undefined) {
      setIndex(next)
      return true
    }
    if (matches.length && (e.key === 'Enter' || e.key === 'Tab')) {
      apply(matches[current])
      return true
    }
    return false
  }
  function hover(e: ReactPointerEvent<HTMLDivElement>) {
    if (actions || drag.current || !editor || e.pointerType === 'touch') return
    if (
      popup ||
      !e.currentTarget.contains(e.target as Node) ||
      (e.target as Element).closest('.table-rail,.format-menu')
    ) {
      if (position) setPosition(null)
      return
    }
    const root = editor.view.dom
    const container = wrapper.current!.getBoundingClientRect()
    const children = Array.from(root.children)
    const i = children.findIndex((child) => child.getBoundingClientRect().bottom >= e.clientY - 3)
    const item = children[i]
    if (!item || e.clientY < item.getBoundingClientRect().top - 18) {
      setPosition(null)
      return
    }
    const top = item.getBoundingClientRect().top - container.top
    if (i !== position?.index || position.top !== top) setPosition({ index: i, top })
  }
  function move(e: ReactPointerEvent<HTMLButtonElement>) {
    const d = drag.current
    if (!d || !editor || (Math.abs(d.origin - e.clientY) < 4 && !d.active)) return
    d.active = true
    const children = Array.from(editor.view.dom.children)
    const i = children.findIndex((el) => {
      const r = el.getBoundingClientRect()
      return e.clientY < r.top + r.height / 2
    })
    d.before = i < 0 ? children.length : i
    const top =
      i < 0
        ? children.at(-1)!.getBoundingClientRect().bottom + 4
        : children[i].getBoundingClientRect().top - 4
    setDrop(top - wrapper.current!.getBoundingClientRect().top)
  }
  const range = position && blockRange(editor, position.index)
  function plus() {
    if (!range || !editor) return
    setPopup({ kind: 'block', query: '', after: range.node, from: range.from, to: range.to })
    setIndex(0)
    setPosition(null)
  }

  return (
    <div
      ref={wrapper}
      className={'blocks ' + (hint ? '' : 'no-hint')}
      onPointerMove={hover}
      onPointerLeave={() => {
        if (!actions && !drag.current) setPosition(null)
      }}
    >
      {initial.prefix.length > 2 && (
        <details className="frontmatter">
          <summary>Properties</summary>
          <pre>{initial.prefix}</pre>
        </details>
      )}
      {storeImage && (
        <input
          hidden
          ref={picker}
          type="file"
          multiple
          accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
          aria-label="Insert images"
          onChange={(event) => {
            const files = Array.from(event.currentTarget.files ?? [])
            event.currentTarget.value = ''
            void insertImages(editor, files, storeImage).catch(error)
          }}
        />
      )}
      <EditorContent editor={editor} />
      {peek.content}
      {linking && source && (
        <LinkSelection
          editor={editor}
          source={source}
          notes={notes}
          range={linking}
          close={() => {
            linkText(undefined)
            requestAnimationFrame(() => {
              if (!editor.isDestroyed) editor.view.focus()
            })
          }}
        />
      )}

      {position && range && !popup && (
        <div className="block-tools" style={{ top: position.top }}>
          <IconButton
            icon={Plus}
            size={16}
            label="Add a block below"
            onMouseDown={(e) => e.preventDefault()}
            onClick={plus}
          />
          <IconButton
            icon={GripVertical}
            size={17}
            label="Block actions · Drag to move"
            className="grip"
            onPointerDown={(e) => {
              if (e.button !== 0) return
              e.preventDefault()
              drag.current = {
                index: position.index,
                before: position.index,
                origin: e.clientY,
                active: false,
              }
              e.currentTarget.setPointerCapture(e.pointerId)
            }}
            onPointerMove={move}
            onPointerCancel={() => {
              drag.current = null
              setDrop(null)
            }}
            onPointerUp={(e) => {
              const d = drag.current
              drag.current = null
              setDrop(null)
              if (!d) return
              e.currentTarget.releasePointerCapture(e.pointerId)
              if (d.active) {
                relocate(editor, d.index, d.before)
                setPosition(null)
              } else setActions(!actions)
            }}
            onClick={(e) => {
              if (e.detail === 0) setActions(!actions)
            }}
          />
          {actions && (
            <Popover className="block-actions" close={() => setActions(false)}>
              <Action
                icon={ArrowUp}
                disabled={!position.index}
                onClick={() => {
                  relocate(editor, position.index, position.index - 1)
                  setActions(false)
                }}
              >
                Move up
              </Action>
              <Action
                icon={ArrowDown}
                disabled={position.index >= editor.state.doc.childCount - 1}
                onClick={() => {
                  relocate(editor, position.index, position.index + 2)
                  setActions(false)
                }}
              >
                Move down
              </Action>
              <Action
                icon={Copy}
                onClick={() => {
                  editor.chain().focus().insertContentAt(range.to, range.node.toJSON()).run()
                  setActions(false)
                }}
              >
                Duplicate
              </Action>
              <Action
                icon={Trash2}
                className="danger"
                onClick={() => {
                  editor.chain().focus().deleteRange({ from: range.from, to: range.to }).run()
                  setActions(false)
                  setPosition(null)
                }}
              >
                Delete block
              </Action>
            </Popover>
          )}
        </div>
      )}
      {drop !== null && <div className="drop-line" style={{ top: drop }} />}
      {popup && (
        <InsertMenu
          editor={editor}
          popup={popup}
          options={matches}
          index={current}
          move={setIndex}
          apply={apply}
          filter={(value) => {
            setPopup({ ...popup, query: value })
            setIndex(0)
          }}
          keys={keyHandler.current}
          close={closeMenu}
        />
      )}
      <Formatting
        editor={editor}
        connect={connect}
        ask={askAI}
        clip={clip}
        editLink={() => {
          setUrl(editor.getAttributes('link').href ?? '')
          setLinkError('')
        }}
      />
      {inTable && !popup && <TableTools editor={editor} />}
      {image && readImage && (
        <Pictures start={image} editor={editor} read={readImage} close={() => view(undefined)} />
      )}
      {equation && (
        <EquationDialog editor={editor} initial={equation} close={() => setEquation(null)} />
      )}
      {url !== null && (
        <Dialog title="Edit link" close={() => setUrl(null)}>
          <form
            className="form"
            onSubmit={(e) => {
              e.preventDefault()
              try {
                const address = new URL(url.includes(':') ? url : 'https://' + url)
                if (!['https:', 'http:', 'mailto:'].includes(address.protocol)) throw new Error()
                editor.chain().focus().extendMarkRange('link').setLink({ href: address.href }).run()
                setUrl(null)
              } catch {
                setLinkError('Enter a valid website or mailto address.')
              }
            }}
          >
            <input
              aria-label="Link address"
              data-focus
              placeholder="https://…"
              required
              value={url}
              onChange={(e) => setUrl(e.target.value)}
            />
            {linkError && <span className="danger">{linkError}</span>}
            <div className="form-end">
              <button
                type="button"
                className="button quiet"
                onClick={() => {
                  editor.chain().focus().unsetLink().run()
                  setUrl(null)
                }}
              >
                <Unlink />
                Remove
              </button>
              <button className="button primary">
                <Check />
                Save link
              </button>
            </div>
          </form>
        </Dialog>
      )}
    </div>
  )
}
