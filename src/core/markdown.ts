// Exclude Markdown syntax that a tool must never reinterpret as a link or
// text to rewrite. The mask preserves all source offsets, including CRLF.
function outside(value: string) {
  return value.replace(/[^\r\n]/g, '\u0000')
}
export function proseMask(text: string) {
  return text
    .replace(/^\uFEFF?---\r?\n[\s\S]*?\r?\n(?:---|\.\.\.)(?=\r?\n|$)/, outside)
    .replace(
      /^ {0,3}(\x60{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^ {0,3}\1[\x60~]*[ \t]*\r?$|(?![\s\S]))/gm,
      outside,
    )
    .replace(
      /<!--[\s\S]*?-->|%%[\s\S]*?%%|^[ \t]*\$\$[\s\S]*?\$\$[ \t]*\r?$|^(?:\t| {4})[^\n]+|(\x60+)[^\n\x60]*?\1|\$(?!\s)(?:\\.|[^\n$\\])+\$/gm,
      outside,
    )
}
export function phraseMask(text: string) {
  return proseMask(text).replace(
    /!?\[\[[^\]\n]*?\]\]|!?\[[^\]\n]*\]\([^)\n]*\)|https?:\/\/[^\s]+|<[^>\n]*>|(?:^|\s)#[\p{L}\d_/-]+/gmu,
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
