import { title } from '../core/paths'

export type SharedCopy = {
  markdown: string
  omitted: string[]
}

// This is an export filter, never applied to a file in the user's vault.
// Visible prose, tags, literal examples and web links can still be sensitive,
// so always let the author see and edit the actual payload before publishing.
export function sharedCopy(value: string, format: 'md' | 'tex'): SharedCopy {
  const hidden = new Set<string>()
  const omit = (kind: string, replacement = '') => {
    hidden.add(kind)
    return replacement
  }
  let text = value.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  if (format === 'tex') {
    // Keep an empty % to prevent line breaks from introducing whitespace.
    text = text
      .replace(/\\[\\%]|%[^\n]*/g, (s) =>
        s.startsWith('%') && s.length > 1 ? omit('comments', '%') : s,
      )
      .replace(
        /\\(?:input|include|includegraphics\*?|bibliography|addbibresource|lstinputlisting)(?:\[[^\]\n]*\])?[ \t]*\{[^}\n]*\}/g,
        () => omit('file references'),
      )
    return { markdown: text, omitted: [...hidden] }
  }
  text = text
    .replace(/^---[ \t]*\n(?:[\s\S]*?\n)?(?:---|\.\.\.)[ \t]*(?:\n|$)/, () => omit('properties'))
    .replace(/<!--[\s\S]*?(?:-->|$)|%%[\s\S]*?(?:%%|$)/g, () => omit('comments', ' '))
    .replace(
      /!?\[\[([^\[\]\n|]+)(?:\|([^\]\n]*))?\]\]/g,
      (raw: string, path: string, alias?: string) => {
        if (raw.startsWith('!')) return omit('embeds')
        let label = alias?.trim()
        if (!label) {
          const [target, section] = path.split('#')
          const base = target.trim().split(/[\\/]/).at(-1) ?? ''
          label = title(base) || section?.trim() || ''
        }
        return omit('note links', label)
      },
    )
    .replace(
      /^[ \t]{0,3}\[(?!\^)[^\]\n]+\]:[^\n]*(?:\n[ \t]+(?:<[^>\n]*>|["'(][^\n]*["')]))?/gm,
      () => omit('reference links'),
    )
    .replace(
      /!?\[((?:[^\[\]\\\n]|\\[^\n]|\[[^\[\]\n]*\])*)\]\([ \t\n]*(?:<([^>\n]*)>|((?:[^()\\\s]|\\[^\n]|\((?:[^()\\\s]|\\[^\n]|\([^()\n]*\))*\))*))(?:[ \t\n]+(?:"[^"]*"|'[^']*'|\([^)\n]*\)))?[ \t\n]*\)/g,
      (raw: string, label: string, quoted: string | undefined, plain: string | undefined) => {
        if (raw[0] === '!') return omit('embeds')
        const target = quoted ?? plain ?? ''
        if (/^(?:https?:\/\/|mailto:|#)/i.test(target)) return raw
        return omit('file links', label)
      },
    )
    .replace(/!?\[([^\[\]\n]*)\]\[[^\[\]\n]*\]/g, (raw: string, label: string) =>
      raw.startsWith('!') ? omit('embeds') : omit('reference links', label),
    )
    .replace(/\b(?:file:\/+|obsidian:\/\/|data:[a-z]+\/)[^\s<>"']*/gi, () => omit('file links'))
  return { markdown: text, omitted: [...hidden] }
}
