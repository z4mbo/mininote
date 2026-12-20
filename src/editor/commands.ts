import type { Editor } from '@tiptap/core'
import {
  Heading1,
  Heading2,
  Heading3,
  List,
  ListOrdered,
  ListTodo,
  CodeXml,
  TextQuote,
  Minus,
  Type,
  Table,
  CalendarDays,
  Link2,
  type LucideIcon,
} from 'lucide-react'

export interface Command {
  label: string
  hint: string
  icon: LucideIcon
  aliases: string
  action: (ed: Editor) => unknown
}
export const commands: Command[] = [
  {
    label: 'Text',
    hint: 'Start a paragraph',
    icon: Type,
    aliases: 'paragraph plain',
    action: (e) => e.chain().focus().clearNodes().setParagraph().run(),
  },
  {
    label: 'Heading 1',
    hint: 'Large section heading',
    icon: Heading1,
    aliases: 'h1 title',
    action: (e) => e.chain().focus().setHeading({ level: 1 }).run(),
  },
  {
    label: 'Heading 2',
    hint: 'Medium section heading',
    icon: Heading2,
    aliases: 'h2 subtitle',
    action: (e) => e.chain().focus().setHeading({ level: 2 }).run(),
  },
  {
    label: 'Heading 3',
    hint: 'Small section heading',
    icon: Heading3,
    aliases: 'h3 subtitle',
    action: (e) => e.chain().focus().setHeading({ level: 3 }).run(),
  },
  {
    label: 'To-do list',
    hint: 'Check things off',
    icon: ListTodo,
    aliases: 'task todo checkbox checklist',
    action: (e) => e.chain().focus().toggleTaskList().run(),
  },
  {
    label: 'Bulleted list',
    hint: 'Group a few ideas',
    icon: List,
    aliases: 'ul unordered',
    action: (e) => e.chain().focus().toggleBulletList().run(),
  },
  {
    label: 'Numbered list',
    hint: 'Put steps in order',
    icon: ListOrdered,
    aliases: 'ol ordered',
    action: (e) => e.chain().focus().toggleOrderedList().run(),
  },
  {
    label: 'Quote',
    hint: 'Call out a passage',
    icon: TextQuote,
    aliases: 'blockquote',
    action: (e) => e.chain().focus().toggleBlockquote().run(),
  },
  {
    label: 'Code block',
    hint: 'Write preformatted code',
    icon: CodeXml,
    aliases: 'snippet pre',
    action: (e) => e.chain().focus().toggleCodeBlock().run(),
  },
  {
    label: 'Divider',
    hint: 'Draw a horizontal line',
    icon: Minus,
    aliases: 'line rule hr',
    action: (e) => e.chain().focus().setHorizontalRule().run(),
  },
  {
    label: 'Table',
    hint: 'Add rows and columns',
    icon: Table,
    aliases: 'grid',
    action: (e) => e.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(),
  },
  {
    label: 'Link to note',
    hint: 'Connect to another page',
    icon: Link2,
    aliases: 'wiki backlink',
    action: (e) => e.chain().focus().insertContent('[[').run(),
  },
  {
    label: 'Today',
    hint: 'Insert the current date',
    icon: CalendarDays,
    aliases: 'date',
    action: (e) =>
      e
        .chain()
        .focus()
        .insertContent(new Date().toLocaleDateString(undefined, { dateStyle: 'long' }))
        .run(),
  },
]

export function relocate(editor: Editor, from: number, before: number) {
  const { doc, tr } = editor.state
  if (
    from < 0 ||
    before < 0 ||
    before > doc.childCount ||
    from >= doc.childCount ||
    before === from ||
    before === from + 1
  )
    return
  const offsets: number[] = []
  doc.forEach((_, pos) => offsets.push(pos))
  offsets.push(doc.content.size)
  const target = offsets[before]
  const node = doc.child(from)
  tr.delete(offsets[from], offsets[from + 1])
  tr.insert(tr.mapping.map(target), node)
  editor.view.dispatch(tr)
  editor.view.focus()
}
