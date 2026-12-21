import { phraseMask } from '../core/markdown'

// The model sees only the numbered marks. Their values never leave this
// scope, even when the prompt is copied to another application.
export type Shield = { text: string; prefix: string; values: string[]; prose: boolean }

export function protect(text: string, tex = false): Shield {
  let mask = phraseMask(text)
  const hide = (s: string) => s.replace(/[^\r\n]/g, '\0')
  const cover = (pattern: RegExp) => {
    // Use original offsets. A partly masked URL or comment still needs to
    // be hidden as a whole, including the text on its far side.
    let index = 0,
      next = ''
    for (const m of text.matchAll(pattern)) {
      next += mask.slice(index, m.index) + hide(m[0])
      index = m.index + m[0].length
    }
    if (index) mask = next + mask.slice(index)
  }
  cover(/^\uFEFF?---[ \t]*\r?\n[\s\S]*?\r?\n(?:---|\.\.\.)[ \t]*(?=\r?\n|$)/g)
  cover(/<!--[\s\S]*?(?:-->|$)|%%[\s\S]*?(?:%%|$)/g)
  cover(/^[ \t]*\[[^\[\]\n]+\]:[^\n]*|(?:https?:\/\/|file:\/\/|mailto:|www\.|data:)\S+/gim)
  if (tex)
    cover(
      /(?<!\\)%[^\n]*|\\(?:input|include|includegraphics|bibliography|usepackage)(?:\[[^\]\n]*\])?\{[^}\n]*\}/g,
    )
  const prefix = text.includes('⟦M') ? '⟦M' + crypto.randomUUID().slice(0, 8) + '-' : '⟦M'
  const ranges: { start: number; end: number }[] = []
  for (const block of mask.matchAll(/\0+/g)) {
    const start = block.index,
      end = start + block[0].length
    const prev = ranges.at(-1)
    if (prev && !text.slice(prev.end, start).trim()) prev.end = end
    else ranges.push({ start, end })
  }
  const values: string[] = []
  let cursor = 0,
    out = ''
  for (const { start, end } of ranges) {
    const value = text.slice(start, end)
    const token = value.trim()
    if (!token) continue
    const offset = start + value.indexOf(token)
    values.push(token)
    out += text.slice(cursor, offset) + prefix + values.length + '⟧'
    cursor = offset + token.length
  }
  return { text: out + text.slice(cursor), prefix, values, prose: /\p{L}/u.test(mask) }
}

export function restore(reply: string, shield: Shield) {
  const { prefix, values } = shield
  let cursor = 0,
    result = ''
  function reject(): never {
    throw new Error(
      'The reply changed a protected marker. Check the numbered marks or select a shorter passage. Nothing was changed.',
    )
  }
  for (const [index, value] of values.entries()) {
    const next = prefix + (index + 1) + '⟧'
    const at = reply.indexOf(prefix, cursor)
    if (at < 0 || !reply.startsWith(next, at)) reject()
    result += reply.slice(cursor, at) + value
    cursor = at + next.length
  }
  if (reply.indexOf(prefix, cursor) !== -1) reject()
  return result + reply.slice(cursor)
}
