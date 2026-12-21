import { useState } from 'react'
import { LockKeyhole } from 'lucide-react'
import { Dialog } from '../ui'
import { type Filled, type Form, fieldLimit } from './pattern'

export function LocalFields({
  form,
  original,
  filled,
  apply,
  close,
}: {
  form: Form
  original: Filled
  filled: Filled
  apply: (next: Filled) => void
  close: () => void
}) {
  const [values, set] = useState({ ...filled.values })
  const [error, warn] = useState('')
  const blank = form.fields.find((f) => !filled.values[f.id])
  return (
    <Dialog title="Edit template fields" close={close} className="manual-fields">
      <p>
        <LockKeyhole size={15} />
        Changes here stay out of the AI request.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          const problem = fieldLimit(form, values)
          if (problem) {
            warn(problem)
            return
          }
          apply({ form, values, now: filled.now })
        }}
      >
        <div className="manual-inputs">
          {form.fields.map((field) => {
            const privateField = !Object.hasOwn(original.values, field.id)
            const line = field.style === 'line'
            const list = !line && field.style !== 'paragraph'
            const props = {
              'aria-label': field.name,
              value: values[field.id] ?? '',
              onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
                set({ ...values, [field.id]: e.target.value }),
              maxLength: line ? 500 : 8000,
              'data-focus': blank === field ? true : undefined,
              placeholder: list ? 'One item per line…' : 'Type here…',
            }
            return (
              <label key={field.id}>
                <span>
                  {field.name}
                  {privateField && <small>Kept private</small>}
                </span>
                {line ? (
                  <input className="field" {...props} />
                ) : (
                  <textarea className="field" rows={3} {...props} />
                )}
              </label>
            )
          })}
        </div>
        {error && (
          <p role="alert" className="danger">
            {error}
          </p>
        )}
        <div className="manual-commit">
          <button type="button" className="button quiet" onClick={close}>
            Cancel
          </button>
          <button type="submit" className="button primary">
            Update draft
          </button>
        </div>
      </form>
    </Dialog>
  )
}
