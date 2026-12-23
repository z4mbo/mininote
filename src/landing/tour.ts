// What the tour shows, in order. Each stop is also a notch on its slider.
export const stops = [
  ['write', 0, 'A quiet page for your thoughts', 3600],
  ['margin', 0, 'Notes in the margin, tied to your words', 3500],
  ['margin', 1, 'Open tasks, beside the line they come from', 2900],
  ['blocks', 0, 'Type / to choose a block', 2360],
  ['blocks', 1, 'Keep a checklist in plain Markdown', 1500],
  ['links', 0, 'Type [[ to connect two pages', 2020],
  ['links', 1, 'Linked to your packing list', 1500],
  ['passage', 0, 'Save a passage with a thought of your own', 2650],
  ['passage', 1, 'It keeps the link to its source', 2120],
  ['edit', 0, 'Review an AI correction', 1500],
  ['edit', 1, 'Choose the edits you want', 1780],
  ['edit', 2, 'Apply them to your page', 1500],
  ['scan', 0, 'Turn ideas into linked notes', 4000],
  ['graph', 0, 'Follow the connections in Graph', 4200],
  ['study', 0, 'Come back for a daily review', 3050],
  ['card', 0, 'Make flashcards from your notes', 3600],
  ['quiz', 0, 'Check what you remember', 3820],
  ['template', 0, 'Start a new note from a template', 3000],
  ['together', 0, 'Write together in a shared workspace', 4200],
  ['sync', 0, 'Take your files to another device', 3600],
  // The picture it began with, so the end of the tour is also its start.
  ['write', 0, 'And back to a quiet page', 3900],
] as const
export type Scene = (typeof stops)[number][0]

export const keywords = ['Fushimi Inari', 'Philosopher’s Path', 'Hōnen-in']
/** The words typed in front of the reader. */
export const lines = {
  write: 'Leave a little room in the day for getting lost.',
  links: '[[Pack',
  passage: 'Walk the canal at first light.',
  template: 'A day in Nara',
  together: 'Meet at the tea house at ten.',
}

/** How much of a line is typed so far. */
export function printed(scene: Scene, text: string, elapsed: number) {
  const slow = scene === 'together'
  const typed = (elapsed - (slow ? 640 : 270)) / (slow ? 83 : text.length > 22 ? 51 : 112)
  return text.slice(0, Math.max(0, Math.floor(typed)))
}
/** Where a stop is complete, a moment before the next. */
export const settled = (stop: number) => stops[stop][3] - 800
