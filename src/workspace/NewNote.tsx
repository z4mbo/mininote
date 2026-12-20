import { useState } from 'react'
import {
  ArrowRight,
  ChevronDown,
  FilePlus2,
  FileText,
  Folder,
  FolderPlus,
  LayoutTemplate,
  Plus,
  Sigma,
  Trash2,
  X,
} from 'lucide-react'
import { Dialog, IconButton } from '../ui'
import { availablePath, cleanTitle, extension, isTex, title, validatePath } from '../core/paths'
import {
  beginArticle,
  fillTemplate,
  foldersFor,
  templateFields,
  templatesOf,
} from '../core/templates'
import { message } from '../core/store'
import type { Note } from '../core/model'
import type { WorkspaceActions } from './types'
import './compose.css'
type Props = WorkspaceActions & {
  destination?: string
  created: (id: string, untitled: boolean) => void
  source?: Note
  saveTemplate: boolean
  manage: boolean
}
export function NewNote({
  book,
  show,
  open,
  notify,
  destination,
  created,
  source,
  saveTemplate,
  manage,
}: Props) {
  const { vault, notes } = book.state()
  const [mode, setMode] = useState<'create' | 'manage' | 'template'>(
    saveTemplate ? 'template' : manage ? 'manage' : 'create',
  )
  const [name, setName] = useState(saveTemplate && source ? title(source.path) : '')
  const [pattern, setPattern] = useState(saveTemplate && source ? source.text : '')
  const [tex, changeFormat] = useState(!!(saveTemplate && source && isTex(source.path)))
  const [folder, setFolder] = useState(destination ?? vault.defaultFolder ?? '')
  const [custom, setCustom] = useState(false)
  const [remember, makeDefault] = useState(false)
  const [template, choose] = useState('')
  const [vars, update] = useState<Record<string, string>>({})
  const [error, warn] = useState('')
  const [confirm, remove] = useState<string>()
  const templates = templatesOf(notes)
  const selected = templates.find((n) => n.id === template)
  const values = templateFields(selected?.text ?? '')
  const folders = foldersFor(vault, notes)
  const format = selected ? extension(selected.path) : tex || isTex(name) ? '.tex' : '.md'
  const close = () => show(null)
  const target = mode === 'template' ? 'Templates' : folder.trim()
  const base = cleanTitle(name.replace(/\.(md|tex)$/i, '').trim())
  function submit() {
    warn('')
    try {
      if (target) validatePath(target, true)
      const path = availablePath(
        target,
        base,
        notes.filter((n) => !n.trashed).map((n) => n.path),
        format,
      )
      const finalName = title(path)
      const text =
        mode === 'template'
          ? pattern
          : selected
            ? fillTemplate(selected.text, finalName, target, vars)
            : format === '.tex'
              ? beginArticle(finalName)
              : ''
      const id = book.create(target, finalName + format, text)
      if (mode === 'template') {
        if (!saveTemplate) open(id)
        else {
          const original = source?.id
          if (original) open(original)
          else close()
        }
        notify('Template saved · ' + finalName)
        return
      }
      if (remember) book.setDefaultFolder(target)
      created(id, !name.trim())
    } catch (e) {
      warn(message(e))
    }
  }
  function newTemplate() {
    setName('')
    setPattern('')
    changeFormat(false)
    warn('')
    setMode('template')
  }
  const errorLine = error && (
    <p className="danger" role="alert">
      {error}
    </p>
  )
  if (mode === 'manage')
    return (
      <Dialog title="Templates" close={close} className="compose">
        <div className="form">
          <p>
            Each template is a file in Templates. Edit it like a note. Copies you’ve already made
            won’t change.
          </p>
          {templates.length > 0 && (
            <div>
              {templates.map((n) => (
                <div key={n.id} className="template-row">
                  <button type="button" onClick={() => open(n.id)}>
                    <LayoutTemplate size={16} />
                    <span>{title(n.path)}</span>
                  </button>
                  {confirm === n.id ? (
                    <>
                      <button className="button quiet" onClick={() => remove(undefined)}>
                        Cancel
                      </button>
                      <button
                        className="button danger-fill"
                        onClick={() => {
                          book.trash(n)
                          remove(undefined)
                          notify('Template moved to trash')
                        }}
                      >
                        Trash
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        className="button quiet"
                        onClick={() => {
                          choose(n.id)
                          setMode('create')
                        }}
                      >
                        Use
                      </button>
                      <IconButton
                        icon={Trash2}
                        label={'Delete template ' + title(n.path)}
                        onClick={() => remove(n.id)}
                      />
                    </>
                  )}
                </div>
              ))}
            </div>
          )}
          <div className="form-end">
            <button className="button primary" onClick={newTemplate}>
              <Plus />
              New template
            </button>
          </div>
        </div>
      </Dialog>
    )
  if (mode === 'template')
    return (
      <Dialog
        title={saveTemplate ? 'Save as template' : 'New template'}
        close={close}
        className="compose"
      >
        <form
          className="form"
          onSubmit={(e) => {
            e.preventDefault()
            submit()
          }}
        >
          <label>
            Template name
            <input
              required
              data-focus
              placeholder="Recipe, book, study notes…"
              maxLength={136}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label>
            Template content
            <textarea
              className="field"
              rows={8}
              spellCheck={false}
              aria-label="Template content"
              placeholder={'## Ingredients\n\n- {{ingredient}}\n\n## Method\n\n1. '}
              value={pattern}
              onChange={(e) => setPattern(e.target.value)}
            />
          </label>
          <p>
            Use <code>{'{{title}}'}</code>, <code>{'{{date}}'}</code>, <code>{'{{time}}'}</code> and{' '}
            <code>{'{{folder}}'}</code> for automatic values. Add fields like{' '}
            <code>{'{{author}}'}</code> to fill in when you create a note.
          </p>
          {errorLine}
          <div className="form-end">
            <button type="button" className="button quiet" onClick={close}>
              Cancel
            </button>
            <button className="button primary" disabled={!name.trim()}>
              <LayoutTemplate />
              Save template
            </button>
          </div>
        </form>
      </Dialog>
    )
  return (
    <Dialog title="New note" close={close} className="compose">
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <label className="compose-name">
          <input
            aria-label="New note title"
            data-focus
            placeholder="Untitled"
            maxLength={136}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <span className="format-select">
            {format}
            <ChevronDown size={11} />
            <select
              aria-label="File format"
              disabled={!!selected}
              value={format}
              onChange={(e) => {
                changeFormat(e.target.value === '.tex')
                setName(name.replace(/\.(md|tex)$/i, ''))
              }}
            >
              <option value=".md">Markdown (.md)</option>
              <option value=".tex">LaTeX article (.tex)</option>
            </select>
          </span>
        </label>
        <div className="compose-line">
          <label htmlFor="folder">
            <Folder size={16} />
            Save to
          </label>
          {custom ? (
            <input
              id="folder"
              value={folder}
              autoFocus
              placeholder="Projects/Research"
              onChange={(e) => setFolder(e.target.value)}
            />
          ) : (
            <select id="folder" value={folder} onChange={(e) => setFolder(e.target.value)}>
              {folders.map((p) => (
                <option key={p} value={p}>
                  {p || vault.name + ' · root'}
                  {p === (vault.defaultFolder ?? '') ? ' (default)' : ''}
                </option>
              ))}
            </select>
          )}
          <IconButton
            icon={custom ? X : FolderPlus}
            label={custom ? 'Choose existing folder' : 'New folder'}
            onClick={() => {
              setFolder(custom ? (vault.defaultFolder ?? '') : '')
              setCustom(!custom)
            }}
          />
        </div>
        {(custom || folder !== (vault.defaultFolder ?? '')) && (
          <label className="remember-path">
            <input
              type="checkbox"
              checked={remember}
              onChange={(e) => makeDefault(e.target.checked)}
            />
            Use this folder by default
          </label>
        )}
        <div className="compose-line">
          <label htmlFor="template">
            <LayoutTemplate size={16} />
            Template
          </label>
          <select
            id="template"
            value={template}
            onChange={(e) => {
              if (e.target.value === 'new') {
                newTemplate()
                return
              }
              choose(e.target.value)
              update({})
            }}
          >
            <option value="">{format === '.tex' ? 'LaTeX article' : 'Blank page'}</option>
            {templates.map((n) => (
              <option key={n.id} value={n.id}>
                {title(n.path)}
              </option>
            ))}
            <option value="new">+ Create template…</option>
          </select>
          <IconButton icon={Plus} label="Create template" onClick={newTemplate} />
        </div>
        {values.map((v) => (
          <label key={v}>
            {v}
            <input
              required
              maxLength={400}
              value={Object.hasOwn(vars, v) ? vars[v] : ''}
              onChange={(e) => update({ ...vars, [v]: e.target.value })}
            />
          </label>
        ))}
        {selected && (
          <details className="template-preview">
            <summary>
              <FileText size={14} />
              Preview <ChevronDown size={13} />
            </summary>
            <pre>{fillTemplate(selected.text, base, folder, vars)}</pre>
          </details>
        )}
        {errorLine}
        <div className="form-end">
          <button className="button quiet" type="button" onClick={() => setMode('manage')}>
            <FilePlus2 />
            Templates
          </button>
          <button className="button primary" disabled={custom && !folder.trim()}>
            {format === '.tex' ? (
              <>
                <Sigma />
                Create document
              </>
            ) : (
              <>
                Create note <ArrowRight />
              </>
            )}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
