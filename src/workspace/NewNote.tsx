import { useState } from 'react'
import {
  ChevronDown,
  CornerDownLeft,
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
import { dailyPreferences } from '../core/days'
import { message } from '../core/store'
import { makeNote, type Note } from '../core/model'
import { starters, starterFor } from '../core/starters'
import { coverUrl } from '../core/catalog'
import type { WorkspaceActions } from './types'
import './compose.css'
type Props = WorkspaceActions & {
  destination?: string
  proposed?: string
  preset?: string
  dailyDate?: Date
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
  dailyDate,
  proposed = '',
  preset,
  created,
  source,
  saveTemplate,
  manage,
}: Props) {
  const { vault, notes } = book.state()
  const [mode, setMode] = useState<'create' | 'manage' | 'template'>(
    saveTemplate ? 'template' : manage ? 'manage' : 'create',
  )
  const [name, setName] = useState(saveTemplate && source ? title(source.path) : proposed)
  const [pattern, setPattern] = useState(saveTemplate && source ? source.text : '')
  const [tex, changeFormat] = useState(
    preset === 'latex' || !!(saveTemplate && source && isTex(source.path)),
  )
  const [folder, setFolder] = useState(destination ?? vault.defaultFolder ?? '')
  const [custom, setCustom] = useState(false)
  const [remember, makeDefault] = useState(false)
  const [template, choose] = useState(preset === 'latex' ? '' : (preset ?? ''))
  const [art, illustrate] = useState(dailyDate ? (vault.daily?.cover ?? true) : true)
  const [copiedCover, setCopiedCover] = useState<string>()
  const [vars, update] = useState<Record<string, string>>({})
  const [error, warn] = useState('')
  const [confirm, remove] = useState<string>()
  const [browsing, browse] = useState(false)
  const templates = templatesOf(notes).filter((n) => !dailyDate || !isTex(n.path))
  const starter = starterFor(template)
  const customTemplate = templates.find((n) => n.id === template)
  const selected =
    mode !== 'create'
      ? undefined
      : starter
        ? { path: starter.label + '.md', text: starter.text, cover: starter.art, coverY: undefined }
        : customTemplate
  const hint = starter ? fillTemplate(starter.title, '', folder, {}, dailyDate) : ''
  function chooseTemplate(value: string) {
    choose(value)
    update({})
    warn('')
    illustrate(true)
    if (value) changeFormat(false)
  }
  const values = templateFields(selected?.text ?? '')
  const folders = foldersFor(vault, notes)
  if (destination && !folders.includes(destination)) folders.push(destination)
  const format = selected ? extension(selected.path) : tex || isTex(name) ? '.tex' : '.md'
  const close = () => show(null)
  const target = mode === 'template' ? 'Templates' : folder.trim()
  const base = cleanTitle(
    (name.trim() || (mode === 'create' ? hint : '')).replace(/\.(md|tex)$/i, '').trim(),
  )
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
            ? fillTemplate(selected.text, finalName, target, vars, dailyDate)
            : format === '.tex'
              ? beginArticle(finalName)
              : ''
      const artwork =
        mode === 'template'
          ? saveTemplate
            ? source
            : { cover: copiedCover, coverY: undefined }
          : art
            ? selected
            : undefined
      const next = makeNote(
        path,
        text,
        artwork?.cover ? { cover: artwork.cover, coverY: artwork.coverY } : {},
      )
      const daily =
        mode === 'create' && dailyDate
          ? dailyPreferences({
              folder: target,
              template: customTemplate?.path ?? starter?.slug ?? '',
              cover: art,
            })
          : undefined
      book.addNotes([next])
      const id = next.id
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
      if (remember) {
        if (daily) book.setDaily(daily)
        else book.setDefaultFolder(target)
      }
      created(id, !name.trim() && !hint)
    } catch (e) {
      warn(message(e))
    }
  }
  function newTemplate() {
    setName('')
    chooseTemplate('')
    setCopiedCover(undefined)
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
      <Dialog key="manage" title="Templates" close={close} className="compose">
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
                          chooseTemplate(n.id)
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
        key="template"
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
    <Dialog
      key="create"
      title={dailyDate ? 'New daily note' : 'New note'}
      close={close}
      className="compose compose-note"
    >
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
            readOnly={!!dailyDate}
            placeholder={hint || 'Untitled'}
            maxLength={136}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <span className="format-select">
            {format}
            <ChevronDown size={11} />
            <select
              aria-label="File format"
              disabled={!!selected || !!dailyDate}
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
                  {p || vault.name}
                  {p !== folder && p === (vault.defaultFolder ?? '') ? ' (default)' : ''}
                </option>
              ))}
            </select>
          )}
          {!custom && <ChevronDown size={13} />}
          <IconButton
            icon={custom ? X : FolderPlus}
            label={custom ? 'Choose existing folder' : 'New folder'}
            onClick={() => {
              setFolder(custom ? (vault.defaultFolder ?? '') : '')
              setCustom(!custom)
            }}
          />
        </div>
        {(dailyDate || custom || folder !== (vault.defaultFolder ?? '')) && (
          <label className="remember-path">
            <input
              type="checkbox"
              checked={remember}
              onChange={(e) => makeDefault(e.target.checked)}
            />
            {dailyDate ? 'Use these settings for daily notes' : 'Use this folder by default'}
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
              chooseTemplate(e.target.value)
            }}
          >
            <option value="">{format === '.tex' ? 'LaTeX article' : 'Blank page'}</option>
            {templates.length > 0 && (
              <optgroup label="My templates">
                {templates.map((n) => (
                  <option key={n.id} value={n.id}>
                    {title(n.path)}
                  </option>
                ))}
              </optgroup>
            )}
            <optgroup label="Mininote">
              {starters.map((item) => (
                <option key={item.slug} value={item.slug}>
                  {item.label}
                </option>
              ))}
            </optgroup>
            <option value="new">+ Create template…</option>
          </select>
          <ChevronDown size={13} />
          <IconButton
            icon={Plus}
            label="Create template"
            className="template-new"
            onClick={newTemplate}
          />
        </div>
        <button
          className="starters-toggle"
          type="button"
          aria-expanded={browsing}
          aria-controls="starters"
          onClick={() => browse(!browsing)}
        >
          Browse templates
          <ChevronDown size={13} />
        </button>
        <div id="starters" hidden={!browsing}>
          {format !== '.tex' && (
            <div className="pattern-strip" role="group" aria-label="Starter templates">
              {starters.map((item) => (
                <button
                  type="button"
                  key={item.slug}
                  aria-pressed={starter === item}
                  title={item.hint}
                  onClick={() => chooseTemplate(starter === item ? '' : item.slug)}
                >
                  <img src={coverUrl(item.art, true)} alt="" loading="lazy" />
                  <span>{item.short}</span>
                </button>
              ))}
            </div>
          )}
          <button className="starters-manage" type="button" onClick={() => setMode('manage')}>
            Manage templates
          </button>
        </div>
        {values.length > 0 && (
          <div
            className={'pattern-vars ' + (starter?.slug === 'recipe-book' ? 'paired' : '')}
            key={template}
          >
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
          </div>
        )}
        {selected && (
          <div className="pattern-info">
            {selected.cover && (
              <label className="pattern-cover">
                <input
                  type="checkbox"
                  checked={art}
                  onChange={(e) => illustrate(e.target.checked)}
                />
                Include cover
              </label>
            )}
            <details className="template-preview">
              <summary>
                <FileText size={14} />
                Preview <ChevronDown size={13} />
              </summary>
              <pre>{fillTemplate(selected.text, base, folder, vars, dailyDate)}</pre>
              {starter && (
                <button
                  className="pattern-duplicate"
                  type="button"
                  onClick={() => {
                    setPattern(starter.text)
                    setName(starter.label)
                    setCopiedCover(art ? starter.art : undefined)
                    setMode('template')
                  }}
                >
                  <LayoutTemplate size={14} />
                  Customize this template
                </button>
              )}
            </details>
          </div>
        )}
        {errorLine}
        <div className="form-end">
          <button className="button primary" disabled={custom && !folder.trim()}>
            {format === '.tex' ? (
              <>
                <Sigma />
                Create document
              </>
            ) : (
              <>
                Create note
                <CornerDownLeft />
              </>
            )}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
