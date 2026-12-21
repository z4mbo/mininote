import { Extension } from '@tiptap/core'
import type { Node } from '@tiptap/pm/model'
import { Plugin, PluginKey, type EditorState } from '@tiptap/pm/state'
import { ReplaceStep } from '@tiptap/pm/transform'
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view'
import { linkPattern } from '../core/model'

const key = new PluginKey<DecorationSet>('mininote-wikilinks')
type Ref = { target: string; prefix: number; length: number; offset: number }

function links(doc: Node, editable: boolean, from = 0, to = doc.content.size) {
  const marks: Decoration[] = []
  doc.nodesBetween(from, to, (node, pos, parent) => {
    if (
      !node.isText ||
      !node.text?.includes('[[') ||
      parent?.type.spec.code ||
      node.marks.some((m) => m.type.spec.code || m.type.name === 'link')
    )
      return
    for (const match of node.text.matchAll(linkPattern)) {
      if (
        match.index &&
        (node.text[match.index - 1] === '!' || node.text[match.index - 1] === '\\')
      )
        continue
      const start = pos + match.index
      const end = start + match[0].length
      const label = match[2] ? end - 2 - match[2].length : start + 2
      const info = (offset: number): Ref => ({
        target: match[1],
        prefix: label - start,
        length: end - start,
        offset,
      })
      const hidden = { class: 'wiki-delimiter', 'aria-hidden': 'true' }
      marks.push(
        Decoration.inline(start, label, hidden, info(0)),
        Decoration.inline(
          end - 2,
          end,
          { ...hidden, class: 'wiki-delimiter wiki-end' },
          info(end - 2 - start),
        ),
      )
      if (editable)
        marks.push(
          Decoration.inline(
            label,
            end - 2,
            { class: 'wiki-link', 'data-note': match[1], role: 'link' },
            info(label - start),
          ),
        )
    }
  })
  return marks
}
function active(state: EditorState, allowEdges = false) {
  const pos = state.selection.from
  const set = key.getState(state)
  if (!set) return
  for (const deco of set.find(pos, pos)) {
    const info = deco.spec as Ref
    const start = deco.from - info.offset,
      end = start + info.length
    if (allowEdges || (pos > start && pos < end))
      return { start, label: start + info.prefix, end, value: info.target }
  }
}

export const WikiLinks = Extension.create({
  name: 'wikiLinks',
  addProseMirrorPlugins() {
    return [wikiPlugin(this.editor.options.editable)]
  },
})
export function wikiPlugin(editable: boolean) {
  return new Plugin<DecorationSet>({
    key,
    state: {
      init: (_, state) => DecorationSet.create(state.doc, links(state.doc, editable)),
      apply(tr, previous) {
        if (!tr.docChanged) return previous
        const doc = tr.doc
        // For ordinary typing, map the other decorations and re-scan just
        // the affected top-level block(s), including both halves of a split.
        const range =
          tr.steps.length === 1 && tr.steps[0] instanceof ReplaceStep ? tr.changedRange() : null
        if (!range) return DecorationSet.create(doc, links(doc, editable))
        const first = doc.resolve(range.from),
          last = doc.resolve(range.to)
        const from = first.depth ? first.before(1) : first.pos
        const to = last.depth ? last.after(1) : last.pos
        const mapped = previous.map(tr.mapping, doc)
        return mapped.remove(mapped.find(from, to)).add(doc, links(doc, editable, from, to))
      },
    },
    props: {
      handleDOMEvents: {
        beforeinput(view, event) {
          if (
            !editable ||
            event.inputType !== 'insertText' ||
            !event.data ||
            !event.cancelable ||
            event.isComposing ||
            view.composing ||
            !view.state.selection.empty
          )
            return false
          const ref = active(view.state, true)
          if (
            !ref ||
            (view.state.selection.from !== ref.start && view.state.selection.from !== ref.end)
          )
            return false
          // Some browsers insert a non-breaking space or absorb the next
          // letter into the link. Honor the model cursor at its boundary.
          event.preventDefault()
          view.dispatch(view.state.tr.insertText(event.data).scrollIntoView())
          return true
        },
      },
      decorations(state) {
        const set = key.getState(state)
        if (!editable || !set) return set
        const link = active(state)
        if (!link) return set
        const { start, label, end } = link
        const hidden = set.find(start, end).filter((d) => d.from === start || d.from === end - 2)
        const punctuation = { class: 'wiki-punctuation', 'aria-hidden': 'false' }
        return set
          .remove(hidden)
          .add(state.doc, [
            Decoration.inline(start, label, punctuation),
            Decoration.inline(end - 2, end, punctuation),
          ])
      },
    },
  })
}

export function withinWiki(state: EditorState) {
  const { from, to } = state.selection
  return !!key
    .getState(state)
    ?.find(from, to)
    .some((d) => d.to > from && d.from < to)
}

export function internalLink(element: Element | null) {
  const anchor = element?.closest<HTMLElement>('[data-note],a')
  if (!anchor) return
  if (anchor.dataset.note) return { anchor, value: anchor.dataset.note, kind: 'wiki' as const }
  const href = anchor.getAttribute('href') ?? ''
  if (/^(?![a-z][a-z0-9+.-]*:|\/\/)[^?#]+\.(?:md|tex)(?:#.*)?$/i.test(href))
    return { anchor, value: href, kind: 'md' as const }
}

// Resolve a link beside the caret without editing the note or changing selection.
export function caretLink(view: EditorView) {
  const { state } = view
  if (!state.selection.empty) return
  const activeWiki = active(state, true)
  const pos = activeWiki?.label ?? state.selection.from
  for (const side of [1, -1]) {
    const { node, offset } = view.domAtPos(pos, side)
    const child = node.nodeType === 3 ? node : node.childNodes[offset - (side < 0 ? 1 : 0)]
    const target = internalLink(
      child instanceof Element ? child : (child?.parentElement ?? node.parentElement),
    )
    if (target && (!activeWiki || activeWiki.value === target.value)) return target
  }
}
