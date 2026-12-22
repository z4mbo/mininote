import type { Editor } from '@tiptap/core'
import { TextSelection } from '@tiptap/pm/state'

// Where a place in the old text is once everything between `from` and `end` has
// become as long as `from` to `now`.
export function moved(at: number, from: number, end: number, now: number) {
  if (at <= from) return at
  return at >= end ? at + now - end : Math.min(at, now)
}
export function between(old: string, text: string) {
  const short = Math.min(old.length, text.length)
  let from = 0
  while (from < short && old[from] === text[from]) from++
  let tail = 0
  while (tail < short - from && old.at(-1 - tail) === text.at(-1 - tail)) tail++
  return [from, old.length - tail, text.length - tail] as const
}

// Another tab or a sync can rewrite the open note, and its editor is then set
// up afresh. This takes the caret from the old one, and returns what puts it
// back beside the same words in the new one.
export function hold(paper: HTMLElement, editor: Editor | null) {
  const source = () => paper.querySelector<HTMLTextAreaElement>('textarea.source')
  const { scrollTop } = paper
  const area = source()
  if (area && area === document.activeElement) {
    const { value, selectionStart, selectionEnd, selectionDirection } = area
    return () => {
      const next = source()
      if (!next) return
      const change = between(value, next.value)
      next.focus({ preventScroll: true })
      next.setSelectionRange(
        moved(selectionStart, ...change),
        moved(selectionEnd, ...change),
        selectionDirection,
      )
      paper.scrollTop = scrollTop
    }
  }
  if (area || !editor || editor.isDestroyed || !editor.view.hasFocus()) return
  const { doc, selection } = editor.state
  return (editor: Editor | null) => {
    if (!editor || editor.isDestroyed) return
    const { state, view } = editor
    // Each editor has a schema of its own, and only nodes of one can be compared.
    const old = state.schema.nodeFromJSON(doc.toJSON()).content
    const from = old.findDiffStart(state.doc.content)
    const end = old.findDiffEnd(state.doc.content)
    const place = (at: number) => {
      if (from === null || !end) return state.doc.resolve(at)
      // Where letters repeat, the two ends can pass each other.
      const lap = Math.max(0, from - Math.min(end.a, end.b))
      return state.doc.resolve(moved(at, from, end.a + lap, end.b + lap))
    }
    view.dispatch(
      state.tr.setSelection(TextSelection.between(place(selection.anchor), place(selection.head))),
    )
    view.focus()
    paper.scrollTop = scrollTop
  }
}
