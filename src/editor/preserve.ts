import type { Editor } from '@tiptap/core'
import { diffArrays } from 'diff'
import { unpack } from './extensions'
type Block = { type: string; start: number; end: number; key: string }

/** Map parsed top-level tokens back to their original source ranges. A view change
 * is never an edit. A local edit should not reflow an unrelated list or table. */
function spans(editor: Editor, text: string) {
  // The lexer rewrites the space after a last item that is empty.
  const source = text.trimEnd()
  const tokens = editor.markdown?.instance.lexer(source)
  if (!tokens) return
  let offset = 0
  const result: Block[] = []
  for (const token of tokens) {
    if (!source.startsWith(token.raw, offset)) return
    const body = token.raw.replace(/\n+$/, '')
    // The editor reads a lone `&nbsp;`, as earlier versions wrote, as a blank line.
    if (token.type !== 'space' && body && !/^(?:&nbsp;|\u00a0)$/.test(body))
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

// `-` and `*`, or `1.` and `1)`, begin different lists.
const marker = (list: string) => /^(?:[-+*]|\d+[.)])/.exec(list)?.[0].at(-1)
const swap = (list: string) =>
  list.replace(/^(?:[-+*]|(\d+)([.)]))(?=\s|$)/gm, (bullet, number, dot) =>
    number ? number + (dot === '.' ? ')' : '.') : bullet === '-' ? '*' : '-',
  )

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
    // The original block at each place, whether kept as it was or edited there.
    const origin: (number | undefined)[] = []
    let a = 0
    diff.forEach((run, i) => {
      const other = diff[run.removed ? i + 1 : i - 1]
      const edited = other?.count === run.count && (run.removed ? other.added : other.removed)
      if (!run.removed)
        for (let n = 0; n < run.count; n++) origin.push(run.added && !edited ? undefined : a++)
      else if (!edited) a += run.count
    })
    origin.push(raw.length)
    let out = '',
      last = ''
    for (let b = 0; ; b++) {
      const at = origin[b] ?? -1
      const same = before[at] === next[b]?.key
      const both = same && before[at - 1] === next[b - 1]?.key
      let gap = md.slice(next[b - 1]?.end ?? 0, next[b]?.start)
      const still =
        at === (b && (origin[b - 1] ?? NaN) + 1) &&
        gap === canonical.slice(baseline[at - 1]?.end ?? 0, baseline[at]?.start)
      if (still) {
        const was = file.content.slice(raw[at - 1]?.end ?? 0, raw[at]?.start)
        // Edited text needs a blank line beside it to remain a block of its own.
        if (both || !b || b === next.length || /\n\s*\n/.test(was)) gap = was
      }
      if (b === next.length) return file.serialize(out + gap)
      let text = same
        ? file.content.slice(raw[at].start, raw[at].end)
        : md.slice(next[b].start, next[b].end)
      // The file can use another marker than the serializer to keep lists apart.
      if (!(still && both) && next[b - 1]?.type === 'list' && /list$/i.test(next[b].type))
        if (marker(text) === marker(last)) text = swap(text)
      out += gap + text
      last = text
    }
  }
}
