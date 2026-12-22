import type { ColorScheme, ReadingFont } from '../core/model'
import type { Notebook } from '../core/store'

export type Panel =
  | 'share'
  | 'newNote'
  | 'templates'
  | 'calendar'
  | 'passages'
  | 'cook'
  | 'discover'
  | 'saveTemplate'
  | 'aiSettings'
  | 'search'
  | 'commands'
  | 'backup'
  | 'settings'
  | 'trash'
  | 'move'
  | 'history'
  | 'newFolder'
  | 'newVault'
  | 'shortcuts'
  | 'sync'
  | 'openCloud'
  | 'openServer'
  | 'cover'
  | 'vaults'
  | 'demo'
  | 'sourceWarning'
export type Preferences = {
  font: ReadingFont
  size: number
  wide: boolean
  theme: ColorScheme
  spellcheck: boolean
}
export type WorkspaceActions = {
  book: Notebook
  show: (panel: Panel | null) => void
  open: (id: string, terms?: string[]) => void
  create: (folder?: string, proposal?: string) => void
  notify: (text: string) => void
  safe: (action: () => unknown) => void
}
export const defaults: Preferences = {
  font: 'serif',
  size: 16,
  wide: false,
  theme: 'system',
  spellcheck: true,
}
