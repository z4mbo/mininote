import { eligible, matchable, type Span } from './discover'
import { linkIndex, references, wikiPath } from './links'
import type { Note } from './model'
import { linkAppendix } from './trails'

// Resolve against the live library again at commit time. A move, a new file
// shadowing a name, or a concurrent edit must not change the proposal.
export function relatedLink(source: Note, target: Note, notes: Note[], span?: Span) {
  if (source.id === target.id || !eligible(source) || !eligible(target)) return
  const resolve = linkIndex(notes)
  for (const [a, b] of [
    [source, target],
    [target, source],
  ]) {
    const live = notes.find((n) => n.id === a.id)
    if (!live || live.trashed || live.text !== a.text || live.path !== a.path) return
    if (references(a.text).some((r) => resolve(r.value, a.path, r.kind)?.id === b.id)) return
  }
  if (!span) return linkAppendix(source, target, notes)
  const { from, to } = span
  if (from < 0 || to <= from || to > source.text.length || to - from > 190) return
  const word = source.text.slice(from, to)
  if (/[\r\n\0\[\]|]/.test(word) || matchable(source.text).slice(from, to) !== word) return
  let path = wikiPath(target.path)
  if (resolve(path, source.path)?.id !== target.id) path = '/' + path
  if (resolve(path, source.path)?.id !== target.id) return
  const line = '[[' + path + (path === word ? '' : '|' + word) + ']]'
  const text = source.text.slice(0, from) + line + source.text.slice(to)
  if (
    !references(text).some(
      (r) =>
        r.start === from &&
        r.end === from + line.length &&
        resolve(r.value, source.path, r.kind)?.id === target.id,
    )
  )
    return
  return { line, text }
}
