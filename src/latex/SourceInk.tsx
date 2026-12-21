import { memo } from 'react'

const Line = memo(function Line({ line, index }: { line: string; index: number }) {
  const words = line.split(/(\\(?:[a-zA-Z@]+\*?|.)|%.*|[{}[\]$&^_])/g)
  return (
    <span data-source-line={index}>
      {words.map((word, i) => {
        if (i % 2 === 0) return word
        const tone =
          word[0] === '%'
            ? 'comment'
            : word[0] === '\\'
              ? /^\\(?:chapter|part|section|subsection|title|begin|end)\*?$/.test(word)
                ? 'structure'
                : 'command'
              : 'sign'
        return (
          <span className={'tex-' + tone} key={i}>
            {word}
          </span>
        )
      })}
    </span>
  )
})

export function SourceInk({ value }: { value: string }) {
  // Keep the native textarea responsible for editing, IME and selection.
  return (
    <pre className="source tex-ink" aria-hidden="true">
      {value
        .replaceAll('\r\n', '\n')
        .split('\n')
        .map((line, i) => (
          <Line key={i} index={i + 1} line={line} />
        ))}
    </pre>
  )
}
