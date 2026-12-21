import { usePeek } from './Peek'
import { internalLink, withinWiki } from './wiki'
import { Pictures, type Photo } from './Pictures'
import { imageInput, insertImages, type InsertImage } from './insertImage'
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { createPortal } from 'react-dom'
import type { AnyExtension, Content } from '@tiptap/core'
import { EditorContent, useEditor, type Editor } from '@tiptap/react'
import { BubbleMenu } from '@tiptap/react/menus'
import {
  ArrowDown,
  ArrowUp,
  Bold,
  Check,
  Code,
  Copy,
  FileText,
  ImagePlus,
  GripVertical,
  Italic,
  Link2,
  Plus,
  Strikethrough,
  Sigma,
  Waypoints,
  Sparkles,
  Trash2,
  Unlink,
  CornerDownLeft,
} from 'lucide-react'
import { Action, Dialog, IconButton, Popover, external } from '../ui'
import { EquationDialog, type Equation } from './Equation'
import { commands, relocate, type Command } from './commands'
import { sourceWriter } from './preserve'
import { editorExtensions, unpack } from './extensions'
import type { Note } from '../core/model'
import { title } from '../core/paths'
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
  askAI?: () => void
  storeImage?: InsertImage
  readImage?: (path: string) => Promise<Blob | undefined>
  shared?: { content: Content; extensions: AnyExtension[] }
  hint?: boolean
}
type Suggestion = {
  from: number
  to: number
  kind: 'block' | 'note'
  query: string
  x: number
  y: number
  top: number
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
  const pos = editor.view.coordsAtPos(from)
  return {
    from: from - match[0].length,
    to: from,
    kind: block ? 'block' : 'note',
    query: match[1],
    x: pos.left,
    y: pos.bottom + 8,
    top: pos.top - 8,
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
  const suggestionRef = useRef<HTMLDivElement>(null)
  const keyHandler = useRef<(e: KeyboardEvent) => boolean>(() => false)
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
    onBlur: () => setPopup(null),
    shouldRerenderOnTransaction: false,
  })
  useLayoutEffect(() => {
    if (editor && !shared) write.current = sourceWriter(editor, original)
  }, [editor, original])
  useEffect(() => {
    onReady?.(editor)
    return () => onReady?.(null)
  }, [editor, onReady])
  useEffect(() => {
    if (!popup) return
    const hide = (e: Event) => {
      if (!suggestionRef.current?.contains(e.target as Node)) setPopup(null)
    }
    window.addEventListener('scroll', hide, true)
    window.addEventListener('resize', hide)
    return () => {
      window.removeEventListener('scroll', hide, true)
      window.removeEventListener('resize', hide)
    }
  }, [popup])
  useEffect(() => {
    const list = suggestionRef.current
    const current = list?.querySelector<HTMLElement>('.chosen')
    if (!list || !current) return
    if (current.offsetTop < list.scrollTop) list.scrollTop = current.offsetTop
    if (current.offsetTop + current.offsetHeight > list.scrollTop + list.clientHeight)
      list.scrollTop = current.offsetTop + current.offsetHeight - list.clientHeight
  }, [index])

  const peek = usePeek({ editor, source, notes, open: follow, ask: askPair })
  if (!editor) return null
  const query = popup?.query.toLowerCase() ?? ''
  const matches: Command[] =
    popup?.kind === 'note'
      ? notes
          .filter((n) => !n.trashed && n.path.toLowerCase().includes(query))
          .slice(0, 20)
          .map((n) => ({
            icon: FileText,
            label: title(n.path),
            aliases: '',
            hint: n.path,
            action: (ed) =>
              ed
                .chain()
                .focus()
                .insertContent({ type: 'text', text: linkChoice(notes, n, source) })
                .run(),
          }))
      : [
          ...commands,
          ...(storeImage
            ? [
                {
                  icon: ImagePlus,
                  label: 'Image',
                  aliases: 'photo picture upload attachment paste',
                  hint: 'Save a picture in the vault',
                  action: () => picker.current?.click(),
                },
              ]
            : []),
          {
            icon: Sigma,
            label: 'Equation',
            aliases: 'math latex tex formula',
            hint: 'Typeset a LaTeX expression',
            action: () => setEquation({ latex: '', display: true }),
          },
          ...(askAI
            ? [
                {
                  icon: Sparkles,
                  label: 'Ask AI',
                  aliases: 'assistant generate grammar',
                  hint: 'Write, connect or study',
                  action: askAI,
                },
              ]
            : []),
        ].filter((c) => (c.label + ' ' + c.aliases).toLowerCase().includes(query))
  if (popup?.kind === 'note' && query.trim() && !matches.length) {
    const value = popup.query.trim()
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
  function apply(command: Command) {
    if (!editor || !popup) return
    setPopup(null)
    editor.chain().focus().deleteRange({ from: popup.from, to: popup.to }).run()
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
    if (!popup || e.isComposing) return false
    if (e.key === 'Escape') {
      setPopup(null)
      return true
    }
    if (!matches.length) return false
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      setIndex((index + (e.key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length)
      return true
    }
    if (e.key === 'Enter' || e.key === 'Tab') {
      apply(matches[index] ?? matches[0])
      return true
    }
    return false
  }
  function hover(e: ReactPointerEvent<HTMLDivElement>) {
    if (actions || drag.current || !editor || e.pointerType === 'touch') return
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
  const above =
    popup && popup.y + 300 > window.innerHeight && popup.top > window.innerHeight - popup.y
  function plus() {
    if (!range || !editor) return
    const point = range.to
    editor
      .chain()
      .focus()
      .insertContentAt(point, { type: 'paragraph', content: [{ type: 'text', text: '/' }] })
      .setTextSelection(point + 2)
      .run()
    updateMenu(editor)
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

      {position && range && (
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
      {popup &&
        createPortal(
          <div
            ref={suggestionRef}
            role="listbox"
            aria-label="Insert"
            className="popover suggestions"
            style={{
              left: Math.max(8, Math.min(popup.x - 8, window.innerWidth - 282)),
              ...(above ? { bottom: window.innerHeight - popup.top } : { top: popup.y }),
              maxHeight: Math.max(
                120,
                Math.min(324, (above ? popup.top : window.innerHeight - popup.y) - 12),
              ),
            }}
            onMouseDown={(e) => e.preventDefault()}
          >
            <div className="menu-heading">
              {popup.kind === 'block' ? 'Insert block' : 'Link to a note'}
            </div>
            {!matches.length && (
              <p className="muted small">No matches. Keep typing or press Esc.</p>
            )}
            {matches.map(({ label, icon: Icon, hint }, i) => (
              <button
                key={i}
                role="option"
                aria-selected={i === index}
                className={index === i ? 'chosen' : ''}
                onMouseMove={() => setIndex(i)}
                onClick={() => apply(matches[i])}
              >
                <span>
                  <Icon size={18} />
                </span>
                <div>
                  <strong>{label}</strong>
                  <small>{hint}</small>
                </div>
                {index === i && <CornerDownLeft size={13} />}
              </button>
            ))}
          </div>,
          document.body,
        )}
      <BubbleMenu
        editor={editor}
        appendTo={() => document.body}
        options={{ placement: 'top', offset: 8, shift: { padding: 8 }, flip: true }}
        className="format-menu"
        updateDelay={40}
      >
        <div onMouseDown={(e) => e.preventDefault()}>
          <IconButton
            icon={Bold}
            label="Bold"
            onClick={() => editor.chain().focus().toggleBold().run()}
          />
          <IconButton
            icon={Italic}
            label="Italic"
            onClick={() => editor.chain().focus().toggleItalic().run()}
          />
          <IconButton
            icon={Strikethrough}
            label="Strikethrough"
            onClick={() => editor.chain().focus().toggleStrike().run()}
          />
          <IconButton
            icon={Code}
            label="Inline code"
            onClick={() => editor.chain().focus().toggleCode().run()}
          />
          <span />
          <IconButton icon={Waypoints} label="Link selection to note" onClick={connect} />
          {askAI && <IconButton icon={Sparkles} label="Ask AI about selection" onClick={askAI} />}
          <IconButton
            icon={Link2}
            label="Edit link"
            onClick={() => {
              setUrl(editor.getAttributes('link').href ?? '')
              setLinkError('')
            }}
          />
        </div>
      </BubbleMenu>
      {inTable && (
        <div className="table-actions">
          <button onClick={() => editor.chain().focus().addRowAfter().run()}>+ Row</button>
          <button onClick={() => editor.chain().focus().addColumnAfter().run()}>+ Column</button>
          <button onClick={() => editor.chain().focus().deleteRow().run()}>− Row</button>
          <button onClick={() => editor.chain().focus().deleteColumn().run()}>− Column</button>
          <button onClick={() => editor.chain().focus().deleteTable().run()}>Remove table</button>
        </div>
      )}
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
