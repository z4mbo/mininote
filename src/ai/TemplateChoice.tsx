import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, Check, ChevronRight, LayoutTemplate, Search, X } from 'lucide-react'
import type { Note } from '../core/model'
import { Dialog, IconButton } from '../ui'
import { Artwork } from '../workspace/Covers'
import { formOf, patterns, withoutFields, type Form, type Pattern } from './pattern'
import './template-choice.css'

const descriptions = {
  line: 'Text',
  paragraph: 'Paragraph',
  checklist: 'Checklist',
  steps: 'Steps',
  bullets: 'List',
}

function Thumb({ item }: { item: Pattern }) {
  return (
    <i className="pattern-print" aria-hidden="true">
      {item.cover ? (
        <Artwork id={item.cover} y={item.coverY} thumb />
      ) : (
        <LayoutTemplate size={16} />
      )}
    </i>
  )
}
function Picker({
  notes,
  selected,
  onChoose,
  close,
}: {
  notes: Note[]
  selected?: Form
  onChoose: (form: Form) => void
  close: () => void
}) {
  const options = useMemo(() => patterns(notes), [notes])
  const [query, filter] = useState('')
  const [selectedId, select] = useState(selected?.pattern.id ?? '')
  const rows = useMemo(
    () =>
      options
        .filter((item) =>
          (item.name + ' ' + (item.folder ?? ''))
            .toLowerCase()
            .includes(query.trim().toLowerCase()),
        )
        .slice(0, 100),
    [options, query],
  )
  const current = rows.find((p) => p.id === selectedId) ?? rows[0]
  const form = useMemo(() => (current ? formOf(current) : null), [current])
  const [skipped, exclude] = useState(
    () =>
      new Map<string, Set<string>>(
        selected
          ? [
              [
                selected.pattern.id,
                new Set(
                  formOf(selected.pattern)
                    .fields.filter(
                      (f) => !selected.fields.some((k) => k.id === f.id && k.name === f.name),
                    )
                    .map((f) => f.id),
                ),
              ],
            ]
          : [],
      ),
  )
  const [detail, view] = useState(!!selected)
  const list = useRef<HTMLDivElement>(null)
  const peek = useRef<HTMLDivElement>(null)
  const ignored = skipped.get(current?.id) ?? new Set<string>()
  const count = (form?.fields ?? []).filter((f) => !ignored.has(f.id)).length
  useEffect(() => {
    list.current
      ?.querySelector('button[aria-pressed=true]')
      ?.scrollIntoView({ block: 'nearest', behavior: 'instant' })
    if (peek.current) peek.current.scrollTop = 0
    if (detail && matchMedia('(max-width:670px)').matches)
      peek.current?.focus({ preventScroll: true })
  }, [current, detail])
  function toggle(id: string) {
    const next = new Set(ignored)
    if (ignored.has(id)) next.delete(id)
    else next.add(id)
    exclude(new Map(skipped).set(current.id, next))
  }
  function move(by: number) {
    const target = Math.max(0, Math.min(rows.indexOf(current) + by, rows.length - 1))
    select(rows[target]?.id ?? '')
    return target
  }
  function back() {
    view(false)
    requestAnimationFrame(() =>
      list.current?.querySelector<HTMLButtonElement>('button[aria-pressed=true]')?.focus(),
    )
  }
  const changed = selected?.pattern.id === current?.id && selected?.pattern.text !== current?.text
  return (
    <Dialog
      title="Draft from a template"
      close={close}
      className={'template-choice' + (detail ? ' pattern-detail' : '')}
    >
      <div className="pattern-split">
        <div className="pattern-picker">
          {options.length > 6 && (
            <label className="pattern-find">
              <Search size={16} />
              <input
                aria-label="Find a template"
                placeholder="Find a template…"
                value={query}
                data-focus
                onChange={(e) => {
                  filter(e.target.value)
                  select('')
                }}
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing) return
                  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                    e.preventDefault()
                    move(e.key === 'ArrowDown' ? 1 : -1)
                  } else if (e.key === 'Enter' && current) {
                    e.preventDefault()
                    view(true)
                    peek.current?.focus()
                  }
                }}
              />
            </label>
          )}
          <div
            className="pattern-index"
            ref={list}
            role="group"
            aria-label="Available templates"
            onKeyDown={(e) => {
              if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
              e.preventDefault()
              const target = move(e.key === 'ArrowDown' ? 1 : -1)
              list.current?.querySelectorAll('button')[target]?.focus({ preventScroll: true })
            }}
          >
            {rows.map((item) => (
              <button
                type="button"
                aria-pressed={item === current}
                key={item.id}
                onFocus={() => {
                  if (!matchMedia('(max-width:670px)').matches) select(item.id)
                }}
                onClick={() => {
                  select(item.id)
                  view(true)
                }}
              >
                <Thumb item={item} />
                <span>
                  {item.name}
                  {item.folder && <small>{item.folder}</small>}
                </span>
                <ChevronRight size={14} />
              </button>
            ))}
            {!rows.length && <p>No templates found.</p>}
          </div>
          <p>Save a note as a template to use your own fields here.</p>
        </div>
        {current && form && (
          <section className="pattern-fields">
            <button type="button" className="pattern-return" onClick={back}>
              <ArrowLeft size={15} />
              Templates
            </button>
            <div className="pattern-sheet" tabIndex={-1} ref={peek}>
              <div className="form-painting" key={current.id} aria-hidden="true">
                {current.cover ? (
                  <Artwork id={current.cover} y={current.coverY} />
                ) : (
                  <LayoutTemplate size={32} strokeWidth={1.2} />
                )}
              </div>
              <div className="form-paper">
                <h3>{current.name}</h3>
                {changed && <p>The template changed. Review the current fields.</p>}
                {form.problem ? (
                  <p>{form.problem}</p>
                ) : (
                  <fieldset>
                    <legend>Choose what to fill</legend>
                    {form.fields.map((field) => (
                      <label key={field.id}>
                        <input
                          type="checkbox"
                          aria-label={'Include ' + field.name}
                          checked={!ignored.has(field.id)}
                          onChange={() => toggle(field.id)}
                        />
                        <span>
                          <Check size={12} />
                        </span>
                        <span>{field.name}</span>
                        <small>{descriptions[field.style]}</small>
                      </label>
                    ))}
                  </fieldset>
                )}
              </div>
            </div>
            <div className="pattern-apply">
              <p>
                Only the selected field names and types go with your request. The rest of the
                template stays here.
              </p>
              <button
                type="button"
                className="button primary"
                disabled={!count}
                onClick={() => onChoose(withoutFields(form, ignored))}
              >
                Use template
              </button>
            </div>
          </section>
        )}
      </div>
    </Dialog>
  )
}

export function TemplateChoice({
  notes,
  form,
  choose,
}: {
  notes: Note[]
  form?: Form
  choose: (value?: Form) => void
}) {
  const [open, show] = useState(false)
  const changed =
    form?.pattern.folder &&
    !notes.some((n) => n.id === form.pattern.id && !n.trashed && n.text === form.pattern.text)
  return (
    <>
      <div className="draft-as">
        <button
          type="button"
          onClick={() => show(true)}
          title={form ? 'Change template' : 'Use a template'}
        >
          {form ? (
            <Thumb item={form.pattern} />
          ) : (
            <i className="pattern-stack" aria-hidden="true">
              <Artwork id="great-wave" thumb />
              <Artwork id="katakura" thumb />
            </i>
          )}
          <span>
            {form ? form.pattern.name : 'Use a template'}
            {form && (
              <small>
                {form.fields.length > 4
                  ? form.fields.length + ' fields'
                  : form.fields.map((f) => f.name).join(' · ')}
              </small>
            )}
          </span>
          {!form && <ChevronRight size={15} />}
        </button>
        {form && <IconButton icon={X} size={16} label="Remove template" onClick={() => choose()} />}
      </div>
      {changed && (
        <p className="ai-error" role="alert">
          This template changed. Choose it again to review its fields.
        </p>
      )}
      {open && (
        <Picker
          notes={notes}
          selected={form}
          onChoose={(value) => {
            choose(value)
            show(false)
          }}
          close={() => show(false)}
        />
      )}
    </>
  )
}
