import { useEffect, useRef, useState } from 'react'
import { InputRule, type Editor } from '@tiptap/core'
import { BlockMath, InlineMath } from '@tiptap/extension-mathematics'
import katex from 'katex'
import 'katex/dist/katex.min.css'
import { Check, Trash2 } from 'lucide-react'
import { Dialog, mod } from '../ui'
export type Equation = { latex: string; display: boolean; pos?: number }
const options = {
  maxSize: 30,
  maxExpand: 700,
  strict: 'ignore' as const,
  trust: false,
  throwOnError: false,
}

export function mathematics(open?: (data: Equation) => void) {
  return [
    InlineMath.extend({
      markdownTokenizer: {
        name: 'inlineMath',
        level: 'inline',
        start: (s: string) => s.indexOf('$'),
        tokenize: (s: string) => {
          // Exclude prices such as "$5 and $10" and allow escaped dollars.
          const found = /^\$(?![\s$])((?:\\.|[^\\$\n])+?)(?<!\s)\$(?![$\d])/.exec(s)
          if (found) return { type: 'inlineMath', raw: found[0], latex: found[1] }
        },
      },
      addInputRules() {
        return [
          new InputRule({
            find: /(?<![\\$])\$(?![\s$])((?:\\.|[^\\$\n])+?)(?<!\s)\$$/,
            handler: ({ state, range, match }) => {
              state.tr.replaceWith(range.from, range.to, this.type.create({ latex: match[1] }))
            },
          }),
        ]
      },
    }).configure({
      katexOptions: options,
      onClick: (node, pos) => open?.({ latex: node.attrs.latex, display: false, pos }),
    }),
    BlockMath.extend({
      addInputRules() {
        return [
          new InputRule({
            find: /^\$\$((?:\\.|[^\\$\n])+?)\$\$$/,
            handler: ({ state, range, match }) => {
              const $from = state.doc.resolve(range.from)
              if ($from.depth && $from.parent.type.name === 'paragraph') {
                state.tr.replaceWith(
                  $from.before(),
                  $from.after(),
                  this.type.create({ latex: match[1].trim() }),
                )
              }
            },
          }),
        ]
      },
    }).configure({
      katexOptions: { ...options, displayMode: true },
      onClick: (node, pos) => open?.({ latex: node.attrs.latex, display: true, pos }),
    }),
  ]
}

export function EquationDialog({
  editor,
  initial,
  close,
}: {
  editor: Editor
  initial: Equation
  close: () => void
}) {
  const [latex, setLatex] = useState(initial.latex)
  const [display, setDisplay] = useState(initial.display)
  const [error, setError] = useState('')
  const preview = useRef<HTMLDivElement>(null)
  const editing = initial.pos !== undefined
  useEffect(() => {
    const target = preview.current!
    try {
      target.replaceChildren()
      if (latex.trim())
        katex.render(latex, target, { ...options, displayMode: display, throwOnError: true })
      setError('')
    } catch {
      setError('Check your LaTeX syntax or try another command.')
    }
  }, [latex, display])
  function apply() {
    if (!latex.trim() || error) return
    const text = latex.trim()
    if (/(?<!\\)\$/.test(text) || (!display && text.includes('\n'))) {
      setError('Leave out the $ delimiters. Use display mode for multiple lines.')
      return
    }
    const node = { type: display ? 'blockMath' : 'inlineMath', attrs: { latex: text } }
    const chain = editor.chain().focus()
    if (initial.pos !== undefined)
      chain.insertContentAt({ from: initial.pos, to: initial.pos + 1 }, node)
    else chain.insertContent(node)
    chain.run()
    close()
  }
  return (
    <Dialog
      title={editing ? 'Edit equation' : 'New equation'}
      close={close}
      className="equation-dialog"
    >
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault()
          apply()
        }}
      >
        <div className="equation-preview" ref={preview} aria-live="polite" />
        <label>
          LaTeX
          <textarea
            required
            maxLength={8192}
            spellCheck={false}
            rows={display ? 4 : 2}
            data-focus
            className="field"
            placeholder={String.raw`\int_0^1 x^2 \,dx`}
            value={latex}
            onChange={(e) => setLatex(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                e.preventDefault()
                apply()
              }
            }}
          />
        </label>
        {error && (
          <small role="alert" className="danger">
            {error}
          </small>
        )}
        <div className="form-end">
          <select
            style={{ width: 'auto', marginRight: 'auto' }}
            aria-label="Equation layout"
            value={display ? 'block' : 'inline'}
            onChange={(e) => setDisplay(e.target.value === 'block')}
          >
            <option value="inline">Inline</option>
            <option value="block">Display</option>
          </select>
          {initial.pos !== undefined && (
            <button
              type="button"
              className="button quiet"
              aria-label="Remove equation"
              onClick={() => {
                editor
                  .chain()
                  .focus()
                  .deleteRange({ from: initial.pos!, to: initial.pos! + 1 })
                  .run()
                close()
              }}
            >
              <Trash2 />
            </button>
          )}
          <button
            className="button primary"
            disabled={!latex.trim() || !!error}
            title={mod + 'Enter'}
          >
            <Check />
            {editing ? 'Save' : 'Insert'}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
