// Exclude Markdown syntax that a tool must never reinterpret as a link or
// text to rewrite. The mask preserves all source offsets, including CRLF.
function outside(value: string) {
  return value.replace(/[^\r\n]+/g, (body) => '\0'.repeat(body.length))
}

// Four spaces can mean either a code block or a nested list item. Only
// recognize the latter beneath a list parent on a preceding line.
export function* indentedCode(text: string) {
  if (!/^(?:\t| {4})\S?/m.test(text)) return
  let parent = false
  for (const row of text.matchAll(/^[^\r\n]+/gm)) {
    const value = row[0]
    const list = /^([ \t]*)(?:[-+*]|\d{1,9}[.)])[ \t]+/.exec(value)
    if (list && (!/^(?:\t| {4})/.test(value) || parent)) {
      parent = true
      continue
    }
    if (!value.trim()) continue
    if (/^(?:\t| {4})/.test(value)) yield { at: row.index, value }
    parent = false
  }
}

export function proseMask(text: string, keepInline = false) {
  const base = text
    .replace(/^\uFEFF?---[ \t]*\r?\n[\s\S]*?\r?\n(?:---|\.\.\.)[ \t]*(?=\r?\n|$)/, outside)
    .replace(
      /^ {0,3}(\x60{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^ {0,3}\1[\x60~]*[ \t]*\r?$|(?![\s\S]))/gm,
      outside,
    )
  let result = '',
    offset = 0
  for (const { at, value } of indentedCode(base)) {
    result += base.slice(offset, at) + '\0'.repeat(value.length)
    offset = at + value.length
  }
  const blocks = offset ? result + base.slice(offset) : base
  // Reading views must preserve measurements, inline code and quantity notation.
  if (keepInline)
    return blocks.replace(/<!--[\s\S]*?(?:-->|(?![\s\S]))|%%[\s\S]*?(?:%%|(?![\s\S]))/g, outside)
  return blocks.replace(
    /<!--[\s\S]*?(?:-->|(?![\s\S]))|%%[\s\S]*?(?:%%|(?![\s\S]))|^[ \t]*\$\$[\s\S]*?(?:\$\$[ \t]*\r?$|(?![\s\S]))|(\x60+)[^\n\x60]*?\1|\$(?!\s)(?:\\.|[^\n$\\])+\$/gm,
    outside,
  )
}
export function phraseMask(text: string) {
  return proseMask(text).replace(
    /!?\[\[[^\[\]\n]*\]\]|!?\[[^\[\]\n]*\]\((?:[^()\n]|\([^()\n]*\))*\)|https?:\/\/[^\s]+|<[^<>\n]*>|(?:^|\s)#[\p{L}\d_/-]+/gmu,
    outside,
  )
}
export function literal(text: string) {
  return text.replace(/[.*+?^\x24{}()|[\]\\]/g, '\\$&')
}
export function wordPattern(name: string, global = false) {
  const escaped = literal(name)
  const first = /^[\p{L}\p{N}]/u.test(name) ? '(?<![\\p{L}\\p{N}_])' : ''
  const last = /[\p{L}\p{N}]$/u.test(name) ? '(?![\\p{L}\\p{N}_])' : ''
  return new RegExp(first + escaped + last, global ? 'giu' : 'iu')
}
