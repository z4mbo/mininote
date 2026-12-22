import { memo, useLayoutEffect, useRef } from 'react'
import katex from 'katex'
import 'katex/dist/katex.min.css'

function Formula({ latex, block }: { latex: string; block: boolean }) {
  const ref = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    if (!ref.current) return
    try {
      katex.render(latex, ref.current, {
        displayMode: block,
        trust: false,
        strict: 'ignore',
        maxExpand: 700,
        maxSize: 30,
        throwOnError: true,
      })
    } catch {
      ref.current.textContent = latex
    }
  }, [latex, block])
  return <span className="study-expression" ref={ref} />
}
// A short quoted phrase stays on one line, in what is shown and never in what is stored.
const hold = (text: string) =>
  text.replace(/“[^”]{1,24}”/g, (quote) => quote.replaceAll(' ', '\u00a0'))
export const StudyText = memo(function StudyText({ text }: { text: string }) {
  if (!text.includes('$')) return <>{hold(text)}</>
  const parts = []
  let from = 0
  const pattern =
    /(?<!\\)\$\$((?:\\.|[^\\$]){1,3000})\$\$|(?<![\\$])\$(?![\s$])((?:\\.|[^\\$\n]){1,1500})(?<!\s)\$(?![$\d])/g
  for (const m of text.matchAll(pattern)) {
    parts.push(hold(text.slice(from, m.index)))
    parts.push(<Formula key={m.index} latex={m[1] ?? m[2]} block={!!m[1]} />)
    from = m.index + m[0].length
  }
  return (
    <>
      {parts}
      {hold(text.slice(from))}
    </>
  )
})
