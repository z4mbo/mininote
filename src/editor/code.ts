import { CodeBlockLowlight } from '@tiptap/extension-code-block-lowlight'
import { createLowlight } from 'lowlight'
import python from 'highlight.js/lib/languages/python'
import typescript from 'highlight.js/lib/languages/typescript'
import javascript from 'highlight.js/lib/languages/javascript'
import rust from 'highlight.js/lib/languages/rust'
import css from 'highlight.js/lib/languages/css'
import bash from 'highlight.js/lib/languages/bash'
import json from 'highlight.js/lib/languages/json'
import sql from 'highlight.js/lib/languages/sql'
import xml from 'highlight.js/lib/languages/xml'
import latex from 'highlight.js/lib/languages/latex'

const light = createLowlight({
  python,
  typescript,
  javascript,
  rust,
  css,
  bash,
  json,
  sql,
  xml,
  latex,
})
const lowlight = {
  ...light,
  // Long snippets and unlabeled fences stay plain. Never guess a language on each keystroke.
  highlightAuto: () => ({ children: [] }),
  highlight: (language: string, value: string) =>
    value.length > 40000 ? { children: [] } : light.highlight(language, value),
}
export const Code = CodeBlockLowlight.extend({
  // Tiptap drops a fence with spaces before it, and its code left the file.
  parseMarkdown(token, helpers) {
    return this.parent!({ ...token, raw: token.raw?.trimStart() }, helpers)
  },
  // A block can hold fences of its own, so its fence is longer than any inside.
  // Only one of tildes can have a backtick after it.
  renderMarkdown(node, helpers) {
    const language: string = node.attrs?.language ?? ''
    const code = helpers.renderChildren(node.content ?? [])
    let fence = language.includes('`') ? '~~~' : '```'
    while (code.includes(fence)) fence += fence[0]
    return fence + language + '\n' + code + '\n' + fence
  },
}).configure({
  lowlight,
  enableTabIndentation: true,
  tabSize: 4,
})
