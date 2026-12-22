import { Marked } from 'marked'
import { describe, expect, it } from 'vitest'
import { MarkdownManager } from '@tiptap/markdown'
import StarterKit from '@tiptap/starter-kit'
import { TaskItem, TaskList } from '@tiptap/extension-list'
import { Table, TableKit } from '@tiptap/extension-table'
import { LeanTable, LeanTaskList } from '../src/editor/extensions'

const lexer = (tasks: typeof TaskList, table: typeof Table) => {
  const marked = new MarkdownManager({
    marked: new Marked() as never,
    extensions: [
      StarterKit,
      tasks,
      TaskItem.configure({ nested: true }),
      table,
      TableKit.configure({ table: false }),
    ],
  }).instance
  return (text: string) => JSON.stringify(marked.lexer(text))
}

describe('the lean tokenizers', () => {
  it('reads every note exactly as the original ones do', () => {
    const lines = [
      '- [ ] do',
      '* [x] done',
      '+ [X]\ttab',
      '   - [ ] deep',
      '- [ ]',
      '- plain',
      '1. one',
      '',
      'words',
      '| a | b |',
      '|:-|-:|',
      '|-|',
      '| `x|y` | 2 |',
      'a | b',
      '- | -',
      '---',
      '# h',
      '```',
      '> - [ ] quoted',
    ]
    // Every run of three lines, on its own and in the middle of a note.
    const original = lexer(TaskList, Table)
    const lean = lexer(LeanTaskList as typeof TaskList, LeanTable as typeof Table)
    for (const a of lines)
      for (const b of lines)
        for (const c of lines)
          for (const text of [`${a}\n${b}\n${c}`, `text\n\n${a}\n${b}\n${c}\n\nend`])
            if (lean(text) !== original(text)) expect(lean(text), text).toBe(original(text))
  })
})
