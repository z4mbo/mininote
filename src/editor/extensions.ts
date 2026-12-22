import {
  Node,
  type JSONContent,
  type MarkdownToken,
  type MarkdownRendererHelpers,
  type RenderContext,
} from '@tiptap/core'
import { Code as InlineCode } from '@tiptap/extension-code'
import { Paragraph } from '@tiptap/extension-paragraph'
import { indentedCode } from '../core/markdown'
import { WikiLinks } from './wiki'
import StarterKit from '@tiptap/starter-kit'
import { Markdown } from '@tiptap/markdown'
import { ListItem, OrderedList, TaskList, TaskItem } from '@tiptap/extension-list'
import { Table, TableKit } from '@tiptap/extension-table'
import { Placeholder } from '@tiptap/extension-placeholder'
import { attachments, type AssetOptions } from './Attachment'
import { Code } from './code'
import { mathematics, type Equation } from './Equation'

/** Tiptap escapes any character that is Markdown somewhere, so a note about R&D
 * said `R&amp;D` on disk, where neither search nor `[[R&D]]` could find it. Only
 * those that would be read as Markdown where they stand need it. */
function plain(text: string): string {
  // shortcut: a paragraph this long keeps Tiptap's escapes, as looking around each
  // mark takes time in proportion to the line. One pass over the text if it matters.
  if (text.length > 20000) return text.replace(/\\\[\\\[([^\n]+?)\\\]\\\]/g, '[[$1]]')
  return text.replace(
    /(`+)(?!`)[^]*?[^`]\1(?!`)|\\\[\\\[([^\n`]+?)\\\]\\\]|\\\[([^[\]\\\n`]+)\\\]|\\([^])|&(amp|lt|gt);/g,
    (all, ticks, link, label, mark, entity, at: number) => {
      const before = text[at - 1] ?? ''
      const after = text.slice(at + all.length, at + all.length + 34)
      const begins = () => !text.slice(text.lastIndexOf('\n', at - 1) + 1, at).trim()
      const word = /^[\p{L}\p{N}]/u
      if (ticks) return all
      if (link) return '[[' + plain(link) + ']]'
      if (label)
        return /^(?:[ xX]$|\^)/.test(label) || /[!\]\\]/.test(before) || /^[([:\]]/.test(after)
          ? all
          : '[' + label + ']'
      if (mark === '_') return word.test(before) && word.test(after) ? mark : all
      if (mark === '*') return /\s/.test(before) && /^\s/.test(after) && !begins() ? mark : all
      if (mark === '~')
        return /^\s?$/.test(before) && word.test(after) && text.split('~').length < 3 ? mark : all
      if (mark === '\\') return word.test(after) ? mark : all
      if (entity === 'amp') return /^#?\w+;/.test(after) ? all : '&'
      // Emphasis does not look inside `<` and `>`, whatever they hold.
      if (entity === 'lt')
        return /^(?: |$)/.test(after) || !/^[a-z!/?]|>|&gt;/i.test(text.slice(at + 4)) ? '<' : all
      if (entity === 'gt') return begins() || /<(?! )/.test(text.slice(0, at)) ? all : '>'
      return all
    },
  )
}

// StarterKit normally unwraps a standalone image as a block. Vault images
// are inline so the surrounding paragraph must survive a round trip.
const NoteParagraph = Paragraph.extend({
  parseMarkdown(token, helpers) {
    if (token.tokens?.length === 1 && token.tokens[0].type === 'image')
      return helpers.createNode('paragraph', undefined, helpers.parseInline(token.tokens))
    return this.parent!(token, helpers)
  },
  // A blank paragraph is a blank line, and the parser reads it back as one.
  // Tiptap writes a literal `&nbsp;` from the second in a row.
  renderMarkdown(node, helpers, context) {
    if (!node.content?.length) return ''
    const text = plain(this.parent!(node, helpers, context)).replace(
      // A line that begins as a heading or a list would reopen as one.
      /^( *)(?:([-+]|#{1,6})|(\d{1,9})([.)]))(?=\s|$)/gm,
      (_, space, mark, number, dot) => space + (mark ? '\\' + mark : number + '\\' + dot),
    )
    // Two breaks in a row would leave an empty line, which ends the paragraph.
    return context.parentType === 'table' ? text : text.replace(/\n {2}(?=\n)/g, '\n\\')
  },
})

/** Two lists with only blank lines between them would reopen as one. Markdown
 * starts another list where the marker changes, from `-` to `*` or `1.` to `1)`. */
function apart(helpers: MarkdownRendererHelpers) {
  let last: string | undefined
  let open: string | undefined
  let blank = false
  let other = false
  return (child: JSONContent, index: number) => {
    if (child.type === 'paragraph' && !child.content?.length) {
      blank = true
      return ''
    }
    const kind = child.type === 'taskList' ? 'bulletList' : child.type
    const joins = open !== undefined && open === kind
    // Bullets and tasks in one list are read apart without help.
    if (!joins || blank || child.type === last) {
      other = joins && !other
      open = /^(?:bullet|ordered)List$/.test(child.type!) ? child.type : undefined
    }
    last = child.type
    blank = false
    return helpers.renderChild!(
      other ? { ...child, attrs: { ...child.attrs, other } } : child,
      index,
    )
  }
}
const marked = (text: string, context: RenderContext) =>
  context.meta?.parentAttrs?.other
    ? text.replace(/^(?:-|(\w+)\.)/, (_, number) => (number ? number + ')' : '*'))
    : text

const NoteKit = StarterKit.extend({
  addExtensions() {
    return this.parent!().map((extension) =>
      extension.name === 'blockquote'
        ? (extension as Node).extend({
            // An empty quote still needs a line to write on.
            parseMarkdown(token, helpers) {
              const quote = this.parent!(token, helpers) as JSONContent
              return quote.content?.length ? quote : { ...quote, content: [{ type: 'paragraph' }] }
            },
            renderMarkdown(node, helpers, context) {
              return this.parent!(node, { ...helpers, renderChild: apart(helpers) }, context)
            },
          })
        : extension.name === 'heading'
          ? (extension as Node).extend({
              renderMarkdown(node, helpers, context) {
                return plain(this.parent!(node, helpers, context))
              },
            })
          : extension,
    )
  },
})

// The document of Starter Kit, with one blank line between its blocks.
const NoteDocument = Node.create({
  name: 'doc',
  topNode: true,
  content: 'block+',
  renderMarkdown: (node, helpers) =>
    (node.content ?? [])
      .map(apart(helpers))
      .map((block) => block.replace(/^\n+|\n+$/g, ''))
      .join('\n\n')
      // A rule on the first line would open front matter.
      .replace(/^---(?=\n|$)/, '***'),
})

// The text of an item is a paragraph wherever it stands among the item's blocks,
// and keeps the `[ ]` that Marked takes out of it.
const paragraphs = (tokens: MarkdownToken[] = []) => {
  const box = tokens[0]?.type === 'checkbox' ? [{ type: 'text', text: tokens[0].raw }] : []
  return tokens
    .slice(box.length)
    .map((token, i) =>
      /^(?:text|paragraph)$/.test(token.type!) && token.tokens
        ? { ...token, type: 'paragraph', tokens: i ? token.tokens : [...box, ...token.tokens] }
        : token,
    )
}
const NoteListItem = ListItem.extend({
  parseMarkdown(token, helpers) {
    return this.parent!(
      { ...token, tokens: paragraphs(token.tokens) },
      {
        ...helpers,
        // Earlier versions wrote this into an empty nested item.
        parseInline: (tokens) =>
          tokens.length === 1 && tokens[0].raw === '&nbsp;' ? [] : helpers.parseInline(tokens),
      },
    )
  },
  renderMarkdown(node, helpers, context) {
    const text = marked(
      // Tiptap only leaves an empty item empty at the first level.
      this.parent!(node, { ...helpers, renderChild: apart(helpers) }, { ...context, level: 1 }),
      context,
    )
    if (context.index || node.content?.[0]?.content?.length) return text
    // A list can only begin with an empty item if nothing follows the marker,
    // and away from the text above, which it would underline.
    return (context.level > 1 ? '\n' : '') + text.replace(/^(\S+) /, '$1')
  },
})
const NoteTaskItem = TaskItem.extend({
  parseMarkdown(token, helpers) {
    return this.parent!(
      { ...token, nestedTokens: paragraphs(token.nestedTokens) },
      { ...helpers, parseChildren: helpers.parseBlockChildren! },
    )
  },
  renderMarkdown(node, helpers, context) {
    return marked(this.parent!(node, { ...helpers, renderChild: apart(helpers) }, context), context)
  },
})

const ordered = OrderedList.config.markdownTokenizer!
const NoteOrderedList = OrderedList.extend({
  parseMarkdown(token, helpers) {
    const list = this.parent!(token, helpers) as JSONContent
    return token.ordered ? { ...list, content: helpers.parseChildren(token.items ?? []) } : list
  },
  markdownTokenizer: {
    ...ordered,
    // Tiptap indents what follows a number by one space less than its marker, so
    // code in a step moved right on each save. Marked reads numbered lists itself.
    tokenize: (src, tokens, lexer) =>
      /^ *\d+[.)]/.test(src) ? undefined : ordered.tokenize(src, tokens, lexer),
  },
})

// Both tokenizers split all the text that follows, at every block, so a long
// note lagged on each key. They only need its first lines to say no.
const tasks = TaskList.config.markdownTokenizer!
export const LeanTaskList = TaskList.extend({
  markdownTokenizer: {
    ...tasks,
    tokenize: (src, tokens, lexer) =>
      /^\s*[-+*]\s+\[[ xX]\]\s/.test(src) ? tasks.tokenize(src, tokens, lexer) : undefined,
  },
})
const leanTasks = LeanTaskList.config.markdownTokenizer!
const NoteTaskList = LeanTaskList.extend({
  markdownTokenizer: {
    ...leanTasks,
    // The list takes the blank lines above it and the end of its last line, and
    // the empty paragraphs around it went missing.
    tokenize(src, tokens, lexer) {
      const list = /^[ \t]*\n/.test(src) ? undefined : leanTasks.tokenize(src, tokens, lexer)
      return list && { ...list, raw: list.raw!.replace(/\n$/, '') }
    },
  },
})
const table = Table.config.markdownTokenizer!
const tableStart = table.start as (src: string) => number
export const LeanTable = Table.extend({
  markdownTokenizer: {
    ...table,
    start: (src) => tableStart(src.split('\n', 3).join('\n')),
  },
})

export function editorExtensions(open?: (data: Equation) => void, assets: AssetOptions = {}) {
  return [
    NoteDocument,
    NoteParagraph,
    NoteListItem,
    NoteOrderedList,
    NoteKit.configure({
      document: false,
      paragraph: false,
      listItem: false,
      orderedList: false,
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
    NoteTaskList,
    NoteTaskItem.configure({
      nested: true,
      a11y: { checkboxLabel: (n) => 'Toggle ' + (n.textContent || 'task') },
    }),
    LeanTable.configure({ resizable: false }),
    TableKit.configure({ table: false }),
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
      return (
        prefix +
        markdown.replaceAll('\n', eol) +
        (content.endsWith('\n') && markdown && !markdown.endsWith('\n') ? eol : '')
      )
    },
  }
}

export function sourceRecommended(text: string) {
  // Preserve constructs with no faithful rich-text equivalent instead of silently flattening them.
  if (text.length > 350000) return true
  const prose = text
    // The table serializer uses a plain <br> to keep the cell on a single
    // Markdown line. The parser supports this exact round trip.
    .replace(/^ {0,3}\|[^\n]*\|[ \t]*\r?$/gm, (row) => row.replaceAll('<br>', ' '))
    .replace(/!\[\[[^\n\]|]+\.(?:png|jpe?g|gif|webp|avif)(?:\|[^\]\n]+)?\]\]/gi, '')
    .replace(/^(\x60{3,}|~{3,})[^\n]*\n[\s\S]*?^\1[\x60~]*[ \t]*\r?$/gm, '')
    .replace(/\x60[^\x60\n]*\x60/g, '')
  return (
    !indentedCode(prose).next().done ||
    /(?:^|\n)(?:[ >]*(?:\[\^[^\]\n]+\]:|\[[^\]\n]+\]:\s|%%|{{|:::)|>\s*\[!)|!\[\[|<!--|<\/?[a-zA-Z][^<>]*>/.test(
      prose,
    )
  )
}
