import {
  BookOpen,
  BookMarked,
  CalendarDays,
  CalendarPlus,
  CheckCheck,
  CodeXml,
  CookingPot,
  CopyPlus,
  Download,
  FilePenLine,
  Files,
  FolderInput,
  FolderOpen,
  FolderPlus,
  GraduationCap,
  History,
  ImagePlus,
  Keyboard,
  Layers,
  LayoutTemplate,
  ListTree,
  Maximize2,
  MessagesSquare,
  Network,
  NotebookPen,
  PenLine,
  Printer,
  RefreshCw,
  Search,
  Settings2,
  Share,
  SquarePen,
  Star,
  TableOfContents,
  TextSearch,
  Trash2,
  Users,
  Waypoints,
  Archive,
  type LucideIcon,
} from 'lucide-react'
import type { Task } from '../ai/tasks'
import type { Note } from '../core/model'
import { dirname, isTex, title } from '../core/paths'
import { starters } from '../core/starters'
import { asRecipe } from '../cook/recipe'
import { templatesOf } from '../core/templates'
import type { Panel } from './types'

type Group =
  'Ask AI' | 'Write' | 'Study' | 'Connect' | 'Library' | 'Template' | 'Calendar' | 'Workspace'
export type CommandTarget =
  | Task
  | Panel
  | 'new'
  | 'recall'
  | 'today'
  | 'graph'
  | 'study'
  | 'outline'
  | 'focus'
  | 'source'
  | 'pdf'
  | 'favorite'
  | 'export'
  | 'library'
  | 'shared'
export type Command = {
  target: CommandTarget
  label: string
  hint: string
  group: Group
  icon: LucideIcon
  alias: string
  shortcut?: string
  preset?: string
}
export type Inventory = {
  notes: Note[]
  note?: Note
  demo: boolean
  desktop: boolean
  graph: boolean
  study: boolean
  outline: boolean
  source: boolean
  focus: boolean
  printing: boolean
}
export function catalog({
  notes,
  note,
  demo,
  desktop,
  graph,
  study,
  outline,
  source,
  focus,
  printing,
}: Inventory) {
  const out: Command[] = []
  function add(
    target: CommandTarget,
    group: Group,
    icon: LucideIcon,
    label: string,
    hint: string,
    alias = '',
    shortcut?: string,
    preset?: string,
  ) {
    out.push({ target, group, icon, label, hint, alias, shortcut, preset })
  }
  const tex = !!note && isTex(note.path)
  if (note && !tex && asRecipe(note.text))
    add(
      'cook',
      'Write',
      CookingPot,
      'Cook this recipe',
      'Check off ingredients and follow the steps. Your note stays exactly as you wrote it.',
      'recipe ingredients directions kitchen time timer ricetta cucina ingredienti preparazione',
    )
  if (note)
    add(
      'recall',
      'Ask AI',
      TextSearch,
      'Ask your vault',
      'Find relevant passages on this device. Choose which ones to use before asking a question.',
      'brain search recall answers question references sources chiedi appunti',
      'Shift+J',
    )
  add(
    'new',
    'Write',
    SquarePen,
    'New note',
    'Pick a folder and a template, or start with a blank Markdown note.',
    'create write blank md nuova nota scrivi',
    'Shift+M',
  )
  if (note && !tex)
    add(
      'discover',
      'Connect',
      Waypoints,
      'Related notes',
      'Compare two passages side by side and decide whether to link the notes.',
      'find connections similar backlinks discover unlinked mentions links connetti collegamenti',
      'Shift+G',
    )
  add(
    'today',
    'Calendar',
    CalendarPlus,
    'Today’s note',
    'Open today’s entry or choose how to start it.',
    'journal diary daily giorno oggi diario',
  )
  if (note)
    add(
      'flashcards',
      'Ask AI',
      Layers,
      'Make flashcards',
      'Make a set from the note or selected text. Review each card before saving.',
      'study learn create generate flash cards ripasso impara carte',
    )
  add(
    'graph',
    'Connect',
    Network,
    graph ? 'Close graph' : 'Open graph',
    'Trace links through your notes and read the passages that connect them.',
    'map paths references rete grafo mappa',
    'G',
  )
  if (note) {
    add(
      'grammar',
      'Ask AI',
      CheckCheck,
      'Fix grammar',
      'Review suggested edits to a passage or the whole note. Pick the corrections you want to keep.',
      'proofread spelling correct improve grammar grammatica correggi',
    )
    add(
      'quiz',
      'Ask AI',
      GraduationCap,
      'Generate a quiz',
      'Build a multiple-choice quiz and check the answers before you study.',
      'test practice study questions learn make create verifica domande',
    )
    if (!tex)
      add(
        'scan',
        'Ask AI',
        Waypoints,
        'Find connections',
        'Scan the text for ideas, review draft notes and link the ones you want.',
        'create linked notes keywords terms connections words scan crea collega parole chiave',
      )
  }
  add(
    'calendar',
    'Calendar',
    CalendarDays,
    'Open calendar',
    'Visit a date, look back through your journal or choose daily note defaults.',
    'day week month daily journal diary calendario diario',
    'Alt+D',
  )
  add(
    'study',
    'Study',
    BookOpen,
    study ? 'Return to study' : 'Open study',
    'Review due flashcards and quizzes or write a new set by hand.',
    'cards learn library spaced repetition decks quiz studio ripasso',
    'Shift+L',
  )
  if (note) {
    add(
      'create',
      'Ask AI',
      FilePenLine,
      'Draft a note with AI',
      'Describe the new note and choose its sources. Nothing is saved until you review the draft.',
      'write generate compose new create an essay scrivi crea nota',
    )
    add(
      'ask',
      'Ask AI',
      MessagesSquare,
      'Ask a question',
      'Ask about this note or a highlighted passage. Add related notes for context.',
      'chat assistant connect model openai gemini mistral claude provider question chiedi domanda',
      'J',
    )
    add(
      'outline',
      'Write',
      ListTree,
      outline && !graph && !study ? 'Hide outline' : 'Outline and backlinks',
      'Jump to a heading and see where other notes refer to this one.',
      'sections headings chapters contents references links indice sezioni',
      'Alt+O',
    )
    add(
      'cover',
      'Write',
      ImagePlus,
      'Change cover',
      'Choose a painting, upload your own image or find one on Wallhaven.',
      'art wallpaper picture image add upload copertina sfondo foto',
    )
    if (tex)
      add(
        'pdf',
        'Write',
        Printer,
        printing ? 'Close PDF' : 'Typeset PDF',
        'Compile the LaTeX source locally and follow a passage back to its line.',
        'tex math render document export preview print',
        'Enter',
      )
    else
      add(
        'source',
        'Write',
        source ? BookOpen : CodeXml,
        source ? 'Edit as blocks' : 'Markdown source',
        'Switch between the file’s source and the block editor.',
        'text mode editor edit rich blocks code raw md file sorgente',
        'Shift+E',
      )
    add(
      'focus',
      'Write',
      Maximize2,
      focus ? 'Leave focus mode' : 'Focus mode',
      'Give the whole page to your note. Press Escape to return.',
      'fullscreen full screen minimal hide tools distraction free zen schermo intero',
      'Shift+F',
    )
    if (!demo && !desktop)
      add(
        'share',
        'Connect',
        Share,
        'Share this note',
        'Review a public copy or bring a copy into a shared workspace.',
        'publish invite collaborate public link unpublish revoke multiplayer condividi pubblica',
        'Alt+S',
      )
    add(
      'move',
      'Library',
      FolderInput,
      'Move this note',
      'Choose another folder in this vault.',
      'file organize sposta cartella',
    )
    add(
      'favorite',
      'Library',
      Star,
      note.favorite ? 'Remove favorite' : 'Add favorite',
      'Keep important notes together in the starred view in Notes.',
      'pin bookmark favorites star preferiti',
    )
    add(
      'saveTemplate',
      'Template',
      CopyPlus,
      'Save as template',
      'Turn this note into an editable pattern for future notes.',
      'new create make pattern reusable modello',
    )
    if (!demo)
      add(
        'history',
        'Write',
        History,
        'Version history',
        'Compare earlier versions and recover a previous draft.',
        'undo restore revision recover previous cronologia versioni',
      )
    add(
      'export',
      'Write',
      Download,
      tex ? 'Export LaTeX' : 'Export Markdown',
      'Download the current note as a file.',
      'download save copy md file scarica esporta',
    )
  }
  add(
    'templates',
    'Template',
    LayoutTemplate,
    'Manage templates',
    'Edit an existing template or create one with your own fields.',
    'new create personal custom pattern make edit modelli modello',
  )
  for (const s of starters)
    add(
      'new',
      'Template',
      NotebookPen,
      'New ' + s.label.toLowerCase(),
      s.hint,
      'create template ' +
        s.name +
        ' ' +
        s.slug +
        ' ' +
        {
          'recipe-book': 'ricetta cucina cook',
          'book-notes': 'libro books reading',
          'daily-journal': 'diario diary',
          'daily-notes': 'plan tasks agenda',
          'study-notes': 'exam impara lezione',
          'second-brain': 'idea secondo cervello',
        }[s.slug],
      undefined,
      s.slug,
    )
  add(
    'new',
    'Write',
    PenLine,
    'New LaTeX document',
    'Start an article in a plain .tex file. Typeset a PDF on this device.',
    'math tex article paper formula equation crea documento',
    undefined,
    'latex',
  )
  add(
    'library',
    'Library',
    TableOfContents,
    'Browse notes',
    'Open folders, recent notes, favorites and tags.',
    'sidebar files library tree tutte note cartelle',
    '\\',
  )
  add(
    'passages',
    'Library',
    BookMarked,
    'Saved passages',
    'Revisit what you quoted, follow the source, or turn a selection into flashcards.',
    'excerpts highlights books reading clippings quotes commonplace citations bookmark study brani sottolineature citazioni libri',
  )
  add(
    'newFolder',
    'Library',
    FolderPlus,
    'New folder',
    'Create a folder in the current vault.',
    'create directory cartella',
  )
  if (!demo) {
    add(
      'vaults',
      'Library',
      FolderOpen,
      'Switch vaults',
      'Open a local vault, connect to a server or choose Mininote Cloud.',
      'open folder files machine obsidian server cloud change vault apri archivio',
    )
    add(
      'newVault',
      'Library',
      Files,
      'New local vault',
      'Start a separate collection of notes on this device.',
      'create local notebook nuova raccolta',
    )
    add(
      'backup',
      'Library',
      Archive,
      'Import & backup',
      'Import notes or export a ZIP. Restoring opens a separate local vault.',
      'archive zip restore download export vault files ripristina importa esporta',
    )
    add(
      'sync',
      'Workspace',
      RefreshCw,
      'Vault sync',
      'Choose a server or Mininote Cloud and review what will sync.',
      'connect key account devices self hosted tailscale cloud sincronizza',
    )
    add(
      'shared',
      'Workspace',
      Users,
      'Shared workspaces',
      'Open shared pages on the web to edit with others or manage public links.',
      'collaboration multiplayer publish public invite team account members settings condivisione',
    )
    add(
      'trash',
      'Library',
      Trash2,
      'Open trash',
      'Find deleted notes and restore them to your vault.',
      'restore recover deleted bin cestino recupera',
    )
  }
  add(
    'settings',
    'Workspace',
    Settings2,
    'Settings',
    'Adjust the theme, typeface, text size and page width.',
    'preferences light dark system font appearance serif mono theme spellcheck impostazioni tema scuro',
    ',',
  )
  add(
    'shortcuts',
    'Workspace',
    Keyboard,
    'Keyboard shortcuts',
    'See the keys for writing, navigation and editing.',
    'keys bindings help shortcut hotkeys tasti comandi',
  )
  add(
    'search',
    'Library',
    Search,
    'Find a note',
    'Search by title, phrase, folder or tag.',
    'open search files cerca nota',
    'K',
  )
  for (const n of templatesOf(notes))
    add(
      'new',
      'Template',
      LayoutTemplate,
      'New from ' + title(n.path),
      dirname(n.path) + ' · Use your saved template and choose where the new note belongs.',
      'create template my personal ' + n.path,
      undefined,
      n.id,
    )
  return out
}

function normal(value: string) {
  return value
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}
/** Punctuation alone, such as a second >, still shows the resting index. */
export const hasTerms = (input: string) => !!normal(input)
export function matchCommands(commands: Command[], input: string) {
  const q = normal(input)
  if (!q) return commands
  const parts = [...new Set(q.split(' '))].slice(0, 12)
  const rows: { item: Command; score: number }[] = []
  for (const item of commands) {
    const label = normal(item.label),
      alias = normal(item.alias),
      group = normal(item.group)
    let score =
      label === q ? 100 : label.startsWith(q) ? 36 : label.includes(q) ? 26 : group === q ? 22 : 0
    const words = label.split(' ')
    const related = alias.split(' ')
    const valid = parts.every((word) => {
      if (words.includes(word)) score += 18
      else if (words.some((x) => x.startsWith(word))) score += 11
      else if (word.length >= 3 && label.includes(word)) score += 7
      else if (group.split(' ').some((x) => x.startsWith(word))) score += 5
      else if (related.some((x) => x.startsWith(word))) score += 4
      else if (word.length >= 3 && alias.includes(word)) score += 2
      else return false
      return true
    })
    if (valid) rows.push({ item, score })
  }
  return rows.sort((a, b) => b.score - a.score).map((row) => row.item)
}

const shelves: [label: string, targets: CommandTarget[]][] = [
  ['Start', ['new', 'search', 'today', 'library', 'calendar']],
  [
    'This note',
    [
      'cook',
      'outline',
      'pdf',
      'source',
      'focus',
      'cover',
      'favorite',
      'move',
      'saveTemplate',
      'history',
      'share',
      'export',
    ],
  ],
  ['Revisit', ['passages', 'study', 'graph', 'discover']],
  ['Ask AI', ['recall', 'ask', 'grammar', 'create', 'flashcards', 'quiz', 'scan']],
  ['Templates', ['templates']],
  ['Vault', ['newFolder', 'vaults', 'newVault', 'backup', 'sync', 'shared', 'trash']],
  ['Mininote', ['settings', 'shortcuts']],
]
export type Section = { label: string; rows: Command[] }
/** The whole index, in reading order. Every command keeps a place, listed above or not. */
export function arrange(commands: Command[]): Section[] {
  const sections = shelves.map(([label]) => ({ label, rows: [] as Command[] }))
  for (const item of commands) {
    const at = shelves.findIndex(([label, targets]) =>
      item.preset ? label === 'Templates' : targets.includes(item.target),
    )
    sections.at(at)!.rows.push(item)
  }
  sections.forEach(({ rows }, i) => {
    const place = (item: Command) => shelves[i][1].indexOf(item.target)
    rows.sort((a, b) => place(a) - place(b))
  })
  return sections.filter((section) => section.rows.length)
}

const related: Record<Group, CommandTarget[]> = {
  'Ask AI': ['recall', 'scan', 'create', 'quiz', 'flashcards', 'ask', 'grammar'],
  Connect: ['graph', 'discover', 'outline', 'scan', 'recall'],
  Study: ['flashcards', 'quiz', 'study', 'recall'],
  Template: ['templates', 'saveTemplate', 'new', 'create'],
  Calendar: ['calendar', 'today', 'new', 'templates'],
  Write: ['outline', 'focus', 'source', 'history', 'cover', 'favorite'],
  Workspace: ['settings', 'shortcuts', 'vaults', 'backup', 'sync', 'shared'],
  Library: ['library', 'passages', 'vaults', 'backup', 'sync', 'search', 'newFolder'],
}
export function lookupCommands(commands: Command[], input: string) {
  const hits = matchCommands(commands, input)
  const count = hits.length
  // Cut before arranging, so a large template folder never pushes out a built-in command.
  if (!hasTerms(input)) {
    const sections = arrange(hits.slice(0, 60))
    return { rows: sections.flatMap((section) => section.rows), count, sections }
  }
  const rows = hits.slice(0, 60)
  if (count && count < 4) {
    const primary = hits[0]
    const group =
      primary.target === 'quiz' || primary.target === 'flashcards' ? 'Study' : primary.group
    for (const id of related[group]) {
      const other = commands.find((c) => c.target === id && !c.preset)
      if (other && !rows.includes(other)) rows.push(other)
      if (rows.length >= 6) break
    }
  }
  const sections: Section[] = []
  if (count) {
    const label = count > 60 ? 'Top 60 commands' : count === 1 ? '1 command' : count + ' commands'
    sections.push({ label, rows: rows.slice(0, count) })
  }
  if (rows.length > count) sections.push({ label: 'Related', rows: rows.slice(count) })
  return { rows, count, sections }
}

/** What Enter does to the selected command, in a word. */
export function verb({ target, label }: Command) {
  const undo = /^(?:Close|Hide|Leave|Return|Edit|Remove|Add)\b/.exec(label)
  if (undo) return undo[0]
  if (target === 'new') return 'Continue'
  if (target === 'export') return 'Download'
  if (target === 'search') return 'Search'
  return 'Open'
}
const onNote = shelves[1][1]
/** Whether the command works on the open page rather than the vault. */
export function aboutNote({ target, group }: Command) {
  return (
    onNote.includes(target) || target === 'discover' || (group === 'Ask AI' && target !== 'recall')
  )
}
