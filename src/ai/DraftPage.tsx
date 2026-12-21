import { Fragment, memo, type ReactNode, useMemo, useState } from 'react'
import { BookOpen, Check, CodeXml, Image as Picture, Square } from 'lucide-react'
import { Lexer, type Token, type MarkedToken } from 'marked'
import { StudyText } from '../study/StudyText'
import './draft.css'

// Treat replies as data. Use the same Markdown lexer as the editor, but never
// turn a reply into HTML, a navigation target, or a request for an image.
function prose(text: string) {
  const pattern = /(!?)\[\[([^\[\]\n|]+)(?:\|([^\]\n]+))?\]\]/g
  const children: ReactNode[] = []
  let from = 0
  for (const match of text.matchAll(pattern)) {
    children.push(<StudyText key={'p' + from} text={text.slice(from, match.index)} />)
    const label = match[3] || match[2].split('/').at(-1)
    children.push(
      match[1] ? (
        <span className="draft-figure" key={match.index}>
          <Picture size={14} />
          {label}
        </span>
      ) : (
        <span className="draft-link" key={match.index}>
          {label}
        </span>
      ),
    )
    from = match.index + match[0].length
  }
  children.push(<StudyText key={'p' + from} text={text.slice(from)} />)
  return children
}
function render(tokens: Token[], level = 0): ReactNode {
  if (level > 30) return tokens.map((t) => t.raw).join('')
  const nest = (tokens: Token[]) => render(tokens, level + 1)
  function show(t: MarkedToken): ReactNode {
    switch (t.type) {
      case 'space':
      case 'def':
        return null
      case 'text':
        return t.tokens ? nest(t.tokens) : prose(t.text)
      case 'paragraph':
        return <p>{nest(t.tokens)}</p>
      case 'heading':
        return <h4 data-depth={t.depth}>{nest(t.tokens)}</h4>
      case 'br':
        return <br />
      case 'hr':
        return <hr />
      case 'escape':
        return t.text
      case 'blockquote':
        return <blockquote>{nest(t.tokens)}</blockquote>
      case 'strong':
        return <strong>{nest(t.tokens)}</strong>
      case 'em':
        return <em>{nest(t.tokens)}</em>
      case 'del':
        return <del>{nest(t.tokens)}</del>
      case 'codespan':
        return <code>{t.text}</code>
      case 'code':
        return (
          <pre>
            <code>{t.text}</code>
          </pre>
        )
      case 'checkbox':
        return (
          <span className="draft-box" role="img" aria-label={t.checked ? 'Done' : 'To do'}>
            {t.checked ? <Check size={14} /> : <Square size={13} />}
          </span>
        )
      case 'list': {
        const items = t.items.map((item, i) => (
          <li data-task={item.task || undefined} key={i}>
            {nest(item.tokens)}
          </li>
        ))
        return t.ordered ? <ol start={t.start || 1}>{items}</ol> : <ul>{items}</ul>
      }
      case 'table':
        return (
          <div className="draft-table" tabIndex={0} role="group" aria-label="Table">
            <table>
              <thead>
                <tr>
                  {t.header.map((h, i) => (
                    <th key={i}>{nest(h.tokens)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {t.rows.map((r, j) => (
                  <tr key={j}>
                    {r.map((v, i) => (
                      <td key={i}>{nest(v.tokens)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      case 'image':
        return (
          <span className="draft-figure">
            <Picture size={14} />
            {t.text || 'Image'}
          </span>
        )
      case 'link':
        return <span className="draft-link">{nest(t.tokens)}</span>
      default:
        return t.raw
    }
  }
  return tokens.map((token, i) => <Fragment key={i}>{show(token as MarkedToken)}</Fragment>)
}

function preview(text: string) {
  if (text.length > 100_000) return null
  const visible = text
    .replace(/^\uFEFF?---[ \t]*\r?\n[\s\S]*?\r?\n(?:---|\.\.\.)[ \t]*(?=\r?\n|$)/, '')
    .replace(/<!--[\s\S]*?(?:-->|$)|%%[\s\S]*?(?:%%|$)/g, '')
    .trim()
  if (!visible) return null
  try {
    return render(Lexer.lex(visible, { gfm: true, breaks: true }))
  } catch {
    return null
  }
}
export const DraftPage = memo(function DraftPage({
  text,
  tex = false,
  source = false,
}: {
  text: string
  tex?: boolean
  source?: boolean
}) {
  const content = useMemo(() => (tex || source ? null : preview(text)), [text, tex, source])
  return (
    <div className="draft-page" dir="auto">
      {content ?? <pre className="draft-source">{text}</pre>}
    </div>
  )
})

export function DraftSwitch({
  source,
  change,
}: {
  source: boolean
  change: (active: boolean) => void
}) {
  return (
    <button type="button" className="draft-switch" onClick={() => change(!source)}>
      {source ? (
        <>
          <BookOpen size={14} />
          Read
        </>
      ) : (
        <>
          <CodeXml size={14} />
          Source
        </>
      )}
    </button>
  )
}

export function Answer({ text, controls }: { text: string; controls?: ReactNode }) {
  const [source, toggle] = useState(false)
  return (
    <div className="ai-text">
      <div className="draft-view">
        {controls}
        <DraftSwitch source={source} change={toggle} />
      </div>
      <DraftPage text={text} source={source} />
    </div>
  )
}
