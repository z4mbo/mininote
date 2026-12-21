import type { Note } from '../core/model'
import { dirname, keyForPath, title } from '../core/paths'
import type { Command } from './commands'

const byFolder = new WeakMap<Note, { path: string; heading: string; folder: string }>()
function labels(note: Note) {
  const cached = byFolder.get(note)
  if (cached) return cached
  const path = keyForPath(note.path)
  const info = { path, heading: title(path), folder: dirname(path) }
  byFolder.set(note, info)
  return info
}
export function localChoices(notes: Note[], query: string, source?: Note, limit = 20) {
  const q = keyForPath(query.trim())
  const folder = source ? labels(source).folder : ''
  const candidates: { note: Note; score: number }[] = []
  for (const note of notes) {
    if (note.trashed || (!q && note.id === source?.id)) continue
    const { path, heading, folder: place } = labels(note)
    if (q && !path.includes(q)) continue
    const rank = !q
      ? 0
      : heading === q
        ? 4
        : heading.startsWith(q)
          ? 3
          : heading.includes(q)
            ? 2
            : 1
    const score = rank * 8 + (place === folder && source ? 2 : 0) + (note.favorite ? 1 : 0)
    candidates.push({ note, score })
  }
  return candidates
    .sort(
      (a, b) =>
        b.score - a.score ||
        b.note.modified - a.note.modified ||
        a.note.path.localeCompare(b.note.path),
    )
    .slice(0, limit)
    .map((c) => c.note)
}
const order = [
  'Text',
  'Heading 1',
  'Heading 2',
  'Heading 3',
  'To-do list',
  'Bulleted list',
  'Numbered list',
  'Quote',
  'Image',
  'Table',
  'Code block',
  'Equation',
  'Link to note',
  'Divider',
  'Today',
  'Ask AI',
]
export function blockChoices(commands: Command[], query: string) {
  const q = query.toLowerCase().trim().replace(/^\//, '')
  if (!q) return [...commands].sort((a, b) => order.indexOf(a.label) - order.indexOf(b.label))
  return commands
    .map((command) => {
      const label = command.label.toLowerCase()
      const terms = (label + ' ' + command.aliases).toLowerCase().split(' ')
      const score =
        label === q
          ? 5
          : terms.includes(q)
            ? 4
            : label.startsWith(q)
              ? 3
              : terms.some((term) => term.startsWith(q))
                ? 2
                : (label + ' ' + command.aliases).toLowerCase().includes(q)
                  ? 1
                  : 0
      return { command, score }
    })
    .filter((c) => c.score)
    .sort((a, b) => b.score - a.score)
    .map((c) => c.command)
}

export function navigateOptions(key: string, index: number, total: number, grid: boolean) {
  if (!total) return
  const columns = grid ? 4 : 1
  if (key === 'ArrowDown') return index + columns >= total ? index % columns : index + columns
  if (key === 'ArrowUp')
    return index - columns < 0
      ? index + Math.floor((total - index - 1) / columns) * columns
      : index - columns
  if (grid) {
    if (key === 'ArrowLeft') return (index + total - 1) % total
    if (key === 'ArrowRight') return (index + 1) % total
  }
  return undefined
}
