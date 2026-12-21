import { describe, it, expect } from 'vitest'
import type { Note } from '../src/core/model'
import { commands } from '../src/editor/commands'
import { blockChoices, localChoices, navigateOptions } from '../src/editor/choices'
const fixture = (path: string, modified: number, extra: Partial<Note> = {}): Note => ({
  path,
  id: path,
  modified,
  text: '',
  ...extra,
})
describe('inline choices', () => {
  it('puts exact names before prefixes, text and folder matches, resolving ties near this page', () => {
    const source = fixture('Books/Ideas.md', 10)
    const notes = [
      fixture('Dawn/Sunlight.md', 10, { favorite: true }),
      fixture('Dawn music.md', 9),
      fixture('Travel/Dawn.md', 2, { favorite: true }),
      fixture('Books/Dawn.md', 1),
      fixture('Books/Before dawn.md', 3),
      fixture('Books/At dawn.md', 11, { trashed: 20 }),
      source,
    ]
    expect(localChoices(notes, 'dawn', source).map((n) => n.path)).toEqual([
      'Books/Dawn.md',
      'Travel/Dawn.md',
      'Dawn music.md',
      'Books/Before dawn.md',
      'Dawn/Sunlight.md',
    ])
    expect(localChoices(notes, '', source).some((n) => n.id === source.id)).toBe(false)
    expect(localChoices(notes, 'Ideas', source)).toEqual([source])
    expect(localChoices(notes, '', source, 1)).toHaveLength(1)
  })
  it('handles incomplete rows in the block grid, and leaves left/right alone while filtering', () => {
    expect(navigateOptions('ArrowDown', 12, 16, true)).toBe(0)
    expect(navigateOptions('ArrowUp', 3, 14, true)).toBe(11)
    expect(navigateOptions('ArrowUp', 0, 3, true)).toBe(0)
    expect(navigateOptions('ArrowRight', 15, 16, true)).toBe(0)
    expect(navigateOptions('ArrowLeft', 0, 16, true)).toBe(15)
    expect(navigateOptions('ArrowDown', 0, 3, false)).toBe(1)
    expect(navigateOptions('ArrowLeft', 0, 3, false)).toBeUndefined()
  })
  it('keeps short aliases useful without requiring the English label', () => {
    expect(blockChoices(commands, 'h2')[0].label).toBe('Heading 2')
    expect(blockChoices(commands, 'todo')[0].label).toBe('To-do list')
    expect(blockChoices(commands, 'tabella')[0].label).toBe('Table')
    expect(blockChoices(commands, 'citazione')[0].label).toBe('Quote')
    expect(blockChoices(commands, 'heading 3')[0].label).toBe('Heading 3')
  })
})
