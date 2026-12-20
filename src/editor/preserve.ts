import type { Editor } from '@tiptap/core'
import { diffArrays } from 'diff'
import { unpack } from './extensions'
type Block = { type: string; start: number; end: number; key: string }

/** Map parsed top-level tokens back to their original source ranges. A view change
 * is never an edit. A local edit should not reflow an unrelated list or table. */
function spans(editor: Editor, source: string) {
  const tokens = editor.markdown?.instance.lexer(source)
  if (!tokens) return
  let offset = 0
  const result: Block[] = []
  for (const token of tokens) {
    if (!source.startsWith(token.raw, offset)) return
    const body = token.raw.replace(/\n+$/, '')
    if (token.type !== 'space' && body)
      result.push({
        type: token.type,
        key: token.type + '\n' + body,
        start: offset,
        end: offset + body.length,
      })
    offset += token.raw.length
  }
  if (offset === source.length) return result
}

export function sourceWriter(editor: Editor, original: string) {
  const file = unpack(original)
  const canonical = editor.getMarkdown()
  const raw = spans(editor, file.content)
  const baseline = spans(editor, canonical)
  const aligned =
    raw &&
    baseline &&
    raw.length === baseline.length &&
    raw.every((b, i) => b.type === baseline[i].type)
  const before = baseline?.map((t) => t.key) ?? []
  return function write(md: string) {
    if (md === canonical) return original
    if (!aligned || !raw.length || !md) return file.serialize(md)
    const next = spans(editor, md)
    if (!next?.length) return file.serialize(md)
    const diff = diffArrays(
      before,
      next.map((t) => t.key),
      { timeout: 24, maxEditLength: 512 },
    )
    if (!diff) return file.serialize(md)
    let out = '',
      a = 0,
      b = 0,
      offset = 0
    for (const run of diff) {
      const size = run.count
      if (!run.removed && !run.added && size > 0) {
        const sameStart = !a && !b
        const sameEnd = a + size === raw.length && b + size === next.length
        const start = sameStart ? 0 : next[b].start
        out += md.slice(offset, start)
        out += file.content.slice(
          sameStart ? 0 : raw[a].start,
          sameEnd ? file.content.length : raw[a + size - 1].end,
        )
        offset = sameEnd ? md.length : next[b + size - 1].end
      }
      if (!run.added) a += size
      if (!run.removed) b += size
    }
    return file.serialize(out + md.slice(offset))
  }
}
