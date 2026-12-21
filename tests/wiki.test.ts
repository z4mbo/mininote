import { describe, it, expect } from 'vitest'
import { Schema } from '@tiptap/pm/model'
import { EditorState, TextSelection } from '@tiptap/pm/state'
import { wikiPlugin, withinWiki } from '../src/editor/wiki'

const schema = new Schema({
  nodes: {
    doc: { content: 'paragraph+' },
    paragraph: { content: 'text*' },
    text: { inline: true },
  },
  marks: { code: { code: true } },
})
function notebook(...rows: string[]) {
  const doc = schema.node(
    'doc',
    null,
    rows.map((r) => schema.node('paragraph', null, r ? schema.text(r) : undefined)),
  )
  const plugin = wikiPlugin(true)
  const state = EditorState.create({ doc, plugins: [plugin] })
  function check(next: EditorState) {
    const rebuilt = EditorState.create({ doc: next.doc, plugins: [plugin] })
    function inspect(s: EditorState) {
      return plugin
        .getState(s)!
        .find()
        .map((d) => ({ from: d.from, to: d.to, ...d.spec }))
    }
    expect(inspect(next)).toEqual(inspect(rebuilt))
    return next
  }
  return { state, plugin, check }
}
describe('incremental wiki links', () => {
  it('updates links inside a paragraph through typing, split, join, undo-like edits and marking code', () => {
    const { state, plugin, check } = notebook('[[A]]', 'Before [[B|a name]] [[C]].', '[[D]]')
    expect(plugin.getState(state)?.find()).toHaveLength(12)
    let next = check(state.apply(state.tr.insertText('An intro. ', 1)))
    next = check(next.apply(next.tr.split(11)))
    next = check(next.apply(next.tr.join(12)))
    const offset = next.doc.child(0).nodeSize + 11
    next = check(next.apply(next.tr.insertText('x', offset)))
    next = check(next.apply(next.tr.delete(offset, offset + 1)))
    next = check(next.apply(next.tr.addMark(1, 16, schema.mark('code'))))
    expect(plugin.getState(next)!.find()).toHaveLength(9)
    next = check(next.apply(next.tr.removeMark(1, 16)))
    expect(plugin.getState(next)!.find()).toHaveLength(12)
  })
  it('retains the same decoration set through cursor moves and distinguishes boundaries', () => {
    const { state, plugin } = notebook('abc[[Green tea|tea]]end')
    const selected = (from: number, to: number) =>
      state.apply(state.tr.setSelection(TextSelection.create(state.doc, from, to)))
    expect(plugin.getState(selected(5, 5))).toBe(plugin.getState(state))
    expect(withinWiki(selected(1, 4))).toBe(false)
    expect(withinWiki(selected(4, 5))).toBe(true)
    expect(withinWiki(selected(8, 19))).toBe(true)
  })
  it('matches a full re-scan over hundreds of edits including block replacement', () => {
    const { state, check } = notebook('First [[A]]', '[[T wo|Two]]', '[[Last one]]')
    let next = state
    let seed = 5
    function random(n: number) {
      seed = (seed * 48271) % 2147483647
      return seed % n
    }
    for (let i = 0; i < 270; i++) {
      const n = random(next.doc.childCount)
      let pos = 1
      for (let j = 0; j < n; j++) pos += next.doc.child(j).nodeSize
      const len = next.doc.child(n).content.size
      const at = pos + random(len + 1)
      const op = random(5)
      const tr =
        op === 0 && len
          ? next.tr.delete(pos, pos + len)
          : op === 1
            ? next.tr.split(at)
            : op === 2 && n
              ? next.tr.join(pos - 1)
              : next.tr.insertText([' ', ']', '[[Test]]', '[[New|name]]'][random(4)], at)
      next = check(next.apply(tr))
    }
  })
})
