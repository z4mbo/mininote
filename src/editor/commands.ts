import type { Note } from '../core/model'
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
  short?: string
  target?: Note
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
    aliases: 'paragraph plain testo paragrafo',
    action: (e) => e.chain().focus().clearNodes().setParagraph().run(),
  },
  {
    label: 'Heading 1',
    hint: 'Large section heading',
    icon: Heading1,
    aliases: 'h1 title titolo titolo1',
    action: (e) => e.chain().focus().setHeading({ level: 1 }).run(),
  },
  {
    label: 'Heading 2',
    hint: 'Medium section heading',
    icon: Heading2,
    aliases: 'h2 subtitle titolo2 sottotitolo',
    action: (e) => e.chain().focus().setHeading({ level: 2 }).run(),
  },
  {
    label: 'Heading 3',
    hint: 'Small section heading',
    icon: Heading3,
    aliases: 'h3 subtitle titolo3 sottotitolo',
    action: (e) => e.chain().focus().setHeading({ level: 3 }).run(),
  },
  {
    label: 'To-do list',
    hint: 'Check things off',
    icon: ListTodo,
    short: 'Checklist',
    aliases: 'task todo checkbox checklist spunta attività compiti',
    action: (e) => e.chain().focus().toggleTaskList().run(),
  },
  {
    label: 'Bulleted list',
    hint: 'Group a few ideas',
    icon: List,
    short: 'Bullets',
    aliases: 'ul unordered punti elenco lista',
    action: (e) => e.chain().focus().toggleBulletList().run(),
  },
  {
    label: 'Numbered list',
    hint: 'Put steps in order',
    icon: ListOrdered,
    short: 'Numbers',
    aliases: 'ol ordered numeri elenco numerato lista numerata',
    action: (e) => e.chain().focus().toggleOrderedList().run(),
  },
  {
    label: 'Quote',
    hint: 'Call out a passage',
    icon: TextQuote,
    aliases: 'blockquote citazione',
    action: (e) => e.chain().focus().toggleBlockquote().run(),
  },
  {
    label: 'Code block',
    hint: 'Write preformatted code',
    icon: CodeXml,
    short: 'Code',
    aliases: 'snippet pre codice',
    action: (e) => e.chain().focus().toggleCodeBlock().run(),
  },
  {
    label: 'Divider',
    hint: 'Draw a horizontal line',
    icon: Minus,
    aliases: 'line rule hr separatore linea',
    action: (e) => e.chain().focus().setHorizontalRule().run(),
  },
  {
    label: 'Table',
    hint: 'Add rows and columns',
    icon: Table,
    aliases: 'grid tabella',
    action: (e) => e.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(),
  },
  {
    label: 'Link to note',
    hint: 'Connect to another page',
    icon: Link2,
    short: 'Link note',
    aliases: 'wiki backlink collega nota collegamento',
    action: (e) => e.chain().focus().insertContent('[[').run(),
  },
  {
    label: 'Today',
    hint: 'Insert the current date',
    icon: CalendarDays,
    aliases: 'date data oggi',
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
