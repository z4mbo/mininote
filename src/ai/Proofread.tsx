import { useMemo, useState } from 'react'
import { BookOpen, Check, ListChecks } from 'lucide-react'
import { correctionMarks, revised, sentence, type Proof } from './corrections'
import { DraftPage, DraftSwitch } from './DraftPage'
import { Margins } from './Margins'
import type { Passage } from './passage'
import './proofread.css'

function display(text: string) {
  if (text.trim()) return text
  if (!text) return ''
  if (text.includes('\n')) return '↵'.repeat(Math.min(3, text.split('\n').length - 1))
  return '␣'.repeat(Math.min(3, text.length))
}

export function Proofread({
  proof,
  source,
  tex,
  passage,
  skipped,
  change,
}: {
  proof: Proof
  source: string
  tex: boolean
  passage: Passage | null
  skipped: Set<number>
  change: (skipped: Set<number>) => void
}) {
  const [focus, trace] = useState(0)
  const [preview, read] = useState(false)
  const [raw, toggle] = useState(false)
  const marks = useMemo(
    () => (passage ? correctionMarks(source, passage, proof) : []),
    [source, passage, proof],
  )
  const active = useMemo(() => proof.changes.map((_, i) => !skipped.has(i)), [proof, skipped])
  const length = proof.changes.length
  if (!length) return <p>No changes to make in this passage.</p>
  const all = skipped.size === 0
  return (
    <section aria-label="Review corrections" className="proofread">
      <div className="proof-top">
        <span aria-live="polite">
          {length - skipped.size} of {length} selected
        </span>
        {preview && !tex && <DraftSwitch source={raw} change={toggle} />}
        {!preview && (
          <button onClick={() => change(all ? new Set(proof.changes.map((_, i) => i)) : new Set())}>
            {all ? 'Clear all' : 'Select all'}
          </button>
        )}
        <button onClick={() => read(!preview)}>
          {preview ? (
            <>
              <ListChecks size={14} />
              Edits
            </>
          ) : (
            <>
              <BookOpen size={14} />
              Preview
            </>
          )}
        </button>
      </div>
      {preview ? (
        <DraftPage text={revised(proof, skipped)} source={raw} tex={tex} />
      ) : (
        <>
          {marks.length > 0 && <Margins terms={marks} selected={active} focus={focus} />}
          {proof.grouped && (
            <p>This rewrite is shown as one change. Read the full draft before applying it.</p>
          )}
          <div className="proof-list">
            {proof.changes.map((item, i) => {
              const { left, right } = sentence(proof, item)
              const from = display(item.before),
                to = display(item.after)
              return (
                <div
                  key={i}
                  data-term={i}
                  data-active={active[i]}
                  data-focus={focus === i}
                  onMouseEnter={() => trace(i)}
                  onFocus={() => trace(i)}
                >
                  <label>
                    <input
                      type="checkbox"
                      checked={active[i]}
                      aria-label={
                        'Change ' +
                        (i + 1) +
                        (from ? ' from ' + from.slice(0, 128) : '') +
                        (to ? ' to ' + to.slice(0, 128) : ' (delete)')
                      }
                      onChange={() => {
                        const next = new Set(skipped)
                        if (active[i]) next.add(i)
                        else next.delete(i)
                        change(next)
                      }}
                      onKeyDown={(e) => {
                        if (!['ArrowDown', 'ArrowUp'].includes(e.key)) return
                        const next = i + (e.key === 'ArrowDown' ? 1 : -1)
                        const target = e.currentTarget
                          .closest('.proof-list')
                          ?.querySelectorAll('input')[next]
                        if (target) {
                          e.preventDefault()
                          target.focus()
                        }
                      }}
                    />
                    <span className="proof-pick">
                      <Check size={12} />
                    </span>
                    <span className="proof-line">
                      {left}
                      {from && <del>{from}</del>}
                      {from && to ? ' ' : ''}
                      {to && (
                        <ins>
                          {to}
                          <svg aria-hidden="true" viewBox="0 0 76 8" preserveAspectRatio="none">
                            <path d="M1 5 Q35 1 74 4" pathLength="1" />
                          </svg>
                        </ins>
                      )}
                      {right}
                    </span>
                  </label>
                </div>
              )
            })}
          </div>
        </>
      )}
    </section>
  )
}
