import { Code as InlineCode } from '@tiptap/extension-code'
import { Paragraph } from '@tiptap/extension-paragraph'
import { Extension } from '@tiptap/core'
import { Plugin } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import StarterKit from '@tiptap/starter-kit'
import { Markdown } from '@tiptap/markdown'
import { TaskList, TaskItem } from '@tiptap/extension-list'
import { TableKit } from '@tiptap/extension-table'
import { Placeholder } from '@tiptap/extension-placeholder'
import { attachments, type AssetOptions } from './Attachment'
import { Code } from './code'
import { mathematics, type Equation } from './Equation'
import { linkPattern } from '../core/model'

// StarterKit normally unwraps a standalone image as a block. Vault images
// are inline so the surrounding paragraph must survive a round trip.
const NoteParagraph = Paragraph.extend({
  parseMarkdown(token, helpers) {
    if (token.tokens?.length === 1 && token.tokens[0].type === 'image')
      return helpers.createNode('paragraph', undefined, helpers.parseInline(token.tokens))
    return this.parent!(token, helpers)
  },
})

const WikiLinks = Extension.create({
  name: 'wikiLinks',
  addProseMirrorPlugins() {
    return [
      new Plugin({
        props: {
          decorations: (state) => {
            const marks: Decoration[] = []
            state.doc.descendants((node, pos, parent) => {
              if (
                !node.isText ||
                !node.text ||
                parent?.type.spec.code ||
                node.marks.some((m) => m.type.spec.code)
              )
                return
              for (const match of node.text.matchAll(linkPattern)) {
                const start = pos + match.index
                if (match.index > 0 && node.text![match.index - 1] === '!') continue
                const end = start + match[0].length
                const labelStart = match[2] ? end - 2 - match[2].length : start + 2
                const editing =
                  this.editor.isEditable &&
                  state.selection.from > start &&
                  state.selection.from < end
                const mode = editing ? 'wiki-punctuation' : 'wiki-delimiter'
                marks.push(
                  Decoration.inline(start, labelStart, {
                    class: mode,
                    'aria-hidden': editing ? 'false' : 'true',
                  }),
                )
                marks.push(
                  Decoration.inline(end - 2, end, {
                    class: mode,
                    'aria-hidden': editing ? 'false' : 'true',
                  }),
                )
                if (this.editor.isEditable)
                  marks.push(
                    Decoration.inline(labelStart, end - 2, {
                      class: 'wiki-link',
                      'data-note': match[1],
                      role: 'link',
                      title: 'Open ' + match[1],
                    }),
                  )
              }
            })
            return DecorationSet.create(state.doc, marks)
          },
        },
      }),
    ]
  },
})

export function editorExtensions(open?: (data: Equation) => void, assets: AssetOptions = {}) {
  return [
    NoteParagraph,
    StarterKit.configure({
      paragraph: false,
      code: false,
      codeBlock: false,
      link: {
        autolink: true,
        openOnClick: false,
        defaultProtocol: 'https',
        enableClickSelection: true,
      },
      underline: false,
      trailingNode: false,
      dropcursor: { color: 'var(--accent)', width: 2 },
    }),
    // Markdown can wrap a code span in emphasis or a link. Keep code
    // innermost and use the same mark order in the collaboration schema.
    InlineCode.extend({ excludes: 'code' }),
    Code,
    attachments(assets),
    ...mathematics(open),
    WikiLinks,
    TaskList,
    TaskItem.configure({
      nested: true,
      a11y: { checkboxLabel: (n) => 'Toggle ' + (n.textContent || 'task') },
    }),
    TableKit.configure({ table: { resizable: false } }),
    Markdown.configure({ indentation: { style: 'space', size: 2 } }),
    Placeholder.configure({
      placeholder: ({ node }) =>
        node.type.name === 'heading' ? 'Heading' : 'Write something, or type ‘/’ for blocks…',
      showOnlyCurrent: true,
      includeChildren: true,
    }),
  ]
}
export function unpack(text: string) {
  const eol = text.includes('\r\n') ? '\r\n' : '\n'
  const prefix =
    text.match(/^\uFEFF?(?:---\r?\n[\s\S]*?\r?\n(?:---|\.\.\.)(?:\r?\n|$))?/)?.[0] ?? ''
  const content = text.slice(prefix.length).replaceAll('\r\n', '\n')
  return {
    prefix,
    content,
    serialize(markdown: string) {
      const md = markdown.replace(/\\\[\\\[([^\n]+?)\\\]\\\]/g, '[[$1]]')
      return (
        prefix +
        md.replaceAll('\n', eol) +
        (content.endsWith('\n') && md && !md.endsWith('\n') ? eol : '')
      )
    },
  }
}

export function sourceRecommended(text: string) {
  // Preserve constructs with no faithful rich-text equivalent instead of silently flattening them.
  const prose = text
    .replace(/!\[\[[^\n\]|]+\.(?:png|jpe?g|gif|webp|avif)(?:\|[^\]\n]+)?\]\]/gi, '')
    .replace(/^(?:\x60{3}|~{3})[^\n]*\n[\s\S]*?^(?:\x60{3}|~{3})[ \t]*\r?$/gm, '')
    .replace(/\x60[^\x60\n]*\x60/g, '')
  return (
    text.length > 350000 ||
    /(?:^|\n)(?: {4}\S|\[\^[^\]]+\]:|\[[^\]]+\]:\s|%%|>\s*\[!|{{|:::)|!\[\[|<\/?[a-zA-Z][^>]*>/.test(
      prose,
    )
  )
}
