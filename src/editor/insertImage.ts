import { Extension, type Editor } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view'
import { fileIsImage } from '../core/assets'
import { cleanTitle } from '../core/paths'

export type InsertImage = (file: File) => Promise<string>
type Anchor = { add: { id: string; pos: number; count: number } } | { remove: string }
const pending = new PluginKey<DecorationSet>('mininote-image-insert')
function marker(count: number) {
  const element = document.createElement('span')
  element.className = 'image-load'
  element.setAttribute('role', 'status')
  element.textContent = count === 1 ? 'Saving image…' : 'Saving ' + count + ' images…'
  return element
}
export function imageDescription(name: string) {
  return cleanTitle(name.replace(/\.[^.]+$/, '').replace(/[\[\]\\*_]/g, ' ')).replace(/\s+/g, ' ')
}
export function imageAttrs(path: string, caption: string) {
  return { path, caption, raw: '![' + caption + '](' + path + ')' }
}

// This marker follows edits while the image is encoded. Nothing temporary
// enters the note, the undo history or the sync protocol.
export async function insertImages(editor: Editor, files: File[], store: InsertImage, at?: number) {
  const images = files.filter(fileIsImage)
  if (!images.length || editor.isDestroyed) return
  if (images.length > 12) throw Error('Insert up to 12 images at a time.')
  const { view } = editor
  const tr = view.state.tr
  const pos = at ?? tr.selection.from
  const $pos = tr.doc.resolve(pos)
  if (!$pos.parent.inlineContent || $pos.parent.type.spec.code)
    throw Error('Choose a paragraph outside a code block first.')
  const id = crypto.randomUUID()
  view.dispatch(tr.setMeta(pending, { add: { id, pos, count: images.length } }))
  try {
    const nodes = []
    for (const file of images) {
      const path = await store(file)
      if (editor.isDestroyed) return
      const attrs = imageAttrs(path, imageDescription(file.name))
      nodes.push(view.state.schema.nodes.vaultImage.create(attrs))
    }
    const here = find(view, id)[0]?.from
    if (here === undefined) return
    const next = view.state.tr
    const current = next.doc.resolve(here)
    if (!current.parent.inlineContent || current.parent.type.spec.code)
      throw Error('The paragraph moved. Please insert the image again.')
    next.insert(here, nodes).setMeta(pending, { remove: id })
    view.dispatch(next.scrollIntoView())
    if (!view.hasFocus() && document.activeElement === document.body) view.focus()
  } finally {
    if (!editor.isDestroyed && find(view, id).length)
      view.dispatch(view.state.tr.setMeta(pending, { remove: id }))
  }
}

function find(view: EditorView, id: string) {
  return pending.getState(view.state)?.find(undefined, undefined, (spec) => spec.id === id) ?? []
}
export function imageInput(store: InsertImage, fail: (problem: unknown) => void) {
  return Extension.create({
    name: 'imageInput',
    addProseMirrorPlugins() {
      const editor = this.editor
      function add(files?: FileList | File[], pos?: number) {
        if (!files || !Array.from(files).some(fileIsImage)) return false
        void insertImages(editor, Array.from(files), store, pos).catch(fail)
        return true
      }
      return [
        new Plugin<DecorationSet>({
          key: pending,
          state: {
            init: () => DecorationSet.empty,
            apply(tr, old) {
              let next = old.map(tr.mapping, tr.doc)
              const meta = tr.getMeta(pending) as Anchor | undefined
              if (meta && 'add' in meta) {
                const { id, pos, count } = meta.add
                next = next.add(tr.doc, [
                  Decoration.widget(pos, () => marker(count), { id, side: -1 }),
                ])
              } else if (meta)
                next = next.remove(
                  next.find(undefined, undefined, (spec) => spec.id === meta.remove),
                )
              return next
            },
          },
          props: {
            decorations: (state) => pending.getState(state),
            handlePaste: (_, event) => add(event.clipboardData?.files),
            handleDrop(view, event, _, moved) {
              if (moved || !event.dataTransfer?.files.length) return false
              const target = view.posAtCoords({ left: event.clientX, top: event.clientY })
              return add(event.dataTransfer.files, target?.pos)
            },
          },
        }),
      ]
    },
  })
}
