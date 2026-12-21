import { Schema, type Node } from '@tiptap/pm/model'
import { fail } from './access'

// The editor schema without browser-only renderers. Replay steps before accepting
// them so a malformed document cannot persist or break every other editor.
function bounded(max: number, min = 1) {
  return (value: unknown) => {
    if (!Number.isSafeInteger(value) || Number(value) > max || Number(value) < min)
      fail('Invalid editor attribute.')
  }
}
const text = { default: '', validate: 'string' }
const optional = { default: null, validate: 'string|null' }
const cell = {
  content: 'block+',
  isolating: true,
  attrs: {
    colspan: { default: 1, validate: bounded(100) },
    rowspan: { default: 1, validate: bounded(100) },
    colwidth: {
      default: null,
      validate: (v: unknown) => {
        if (v === null) return
        if (!Array.isArray(v) || v.length > 100) fail('Invalid column size.')
        v.forEach(bounded(8000, 0))
      },
    },
    align: {
      default: null,
      validate: (v: unknown) => {
        if (v !== null && v !== 'left' && v !== 'right' && v !== 'center')
          fail('Invalid text alignment.')
      },
    },
  },
}
export const schema = new Schema({
  nodes: {
    paragraph: { content: 'inline*', group: 'block' },
    blockquote: { content: 'block+', group: 'block', defining: true },
    bulletList: { content: 'listItem+', group: 'block list' },
    doc: { content: 'block+' },
    hardBreak: { group: 'inline', inline: true, selectable: false, linebreakReplacement: true },
    heading: {
      content: 'inline*',
      group: 'block',
      defining: true,
      attrs: { level: { default: 1, validate: bounded(6) } },
    },
    horizontalRule: { group: 'block' },
    listItem: { content: 'paragraph block*', defining: true },
    orderedList: {
      content: 'listItem+',
      group: 'block list',
      attrs: { start: { default: 1, validate: bounded(1e9, 0) }, type: optional },
    },
    text: { group: 'inline' },
    codeBlock: {
      content: 'text*',
      marks: '',
      group: 'block',
      code: true,
      defining: true,
      attrs: { language: optional },
    },
    vaultImage: {
      group: 'inline',
      inline: true,
      atom: true,
      draggable: true,
      attrs: { path: text, caption: text, raw: text },
    },
    inlineMath: { group: 'inline', inline: true, atom: true, attrs: { latex: text } },
    blockMath: { group: 'block', atom: true, attrs: { latex: text } },
    taskList: { content: 'taskItem+', group: 'block list' },
    taskItem: {
      content: 'paragraph block*',
      defining: true,
      attrs: { checked: { default: false, validate: 'boolean' } },
    },
    table: { content: 'tableRow+', group: 'block', isolating: true },
    tableCell: cell,
    tableHeader: cell,
    tableRow: { content: '(tableCell | tableHeader)*' },
  },
  marks: {
    link: {
      inclusive: true,
      attrs: {
        href: optional,
        target: { default: '_blank', validate: 'string|null' },
        rel: { default: 'noopener noreferrer nofollow', validate: 'string|null' },
        class: optional,
        title: optional,
      },
    },
    bold: {},
    italic: {},
    strike: {},
    code: { excludes: 'code', code: true },
  },
})
export function validateDocument(doc: Node) {
  if (doc.type !== schema.topNodeType) fail('Choose a Markdown document.')
  doc.check()
  const encoded = JSON.stringify(doc)
  if (encoded.length > 180000) fail('This page is too long to share. Split it into shorter pages.')
  return encoded
}
export function initialDocument(json?: string) {
  if (!json) return { type: 'doc', content: [{ type: 'paragraph' }] }
  if (json.length > 180000) fail('This note is too long to share.')
  const doc = schema.nodeFromJSON(JSON.parse(json))
  validateDocument(doc)
  return doc.toJSON() as object
}
