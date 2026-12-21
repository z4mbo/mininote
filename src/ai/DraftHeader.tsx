import { useLayoutEffect, useRef } from 'react'
import { ChevronDown, Folder, Image, Link2 } from 'lucide-react'
import type { Note } from '../core/model'
import { title } from '../core/paths'
import { Artwork } from '../workspace/Covers'
import { IconButton } from '../ui'
import type { Pattern } from './pattern'

export function DraftHeader({
  pattern,
  name,
  change,
  art,
}: {
  pattern?: Pattern
  name: string
  change: (name: string) => void
  art: boolean
}) {
  const area = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => {
    const input = area.current!
    let size = -1,
      active = true
    const resize = () => {
      if (!active) return
      input.style.height = '0px'
      input.style.height = input.scrollHeight + 'px'
    }
    const observer = new ResizeObserver(([entry]) => {
      if (size !== entry.contentRect.width) {
        size = entry.contentRect.width
        resize()
      }
    })
    observer.observe(input)
    resize()
    void document.fonts.ready.then(resize)
    return () => {
      active = false
      observer.disconnect()
    }
  }, [name])
  return (
    <header className="generated-head">
      {art && pattern?.cover && (
        <div className="generated-cover">
          <Artwork id={pattern.cover} y={pattern.coverY} />
        </div>
      )}
      <textarea
        rows={1}
        aria-label="Title"
        ref={area}
        value={name}
        placeholder="New note"
        spellCheck={false}
        maxLength={132}
        onChange={(e) => change(e.target.value.replace(/[\n\r]/g, ' '))}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
            e.preventDefault()
            e.currentTarget.blur()
          }
        }}
      />
    </header>
  )
}
type Props = {
  folders: string[]
  directory: string
  vault: string
  setDirectory: (folder: string) => void
  refs: Note[]
  include: boolean
  addLinks: (value: boolean) => void
  cover?: string
  art: boolean
  illustrate: (value: boolean) => void
}
export function DraftTools({
  folders,
  directory,
  vault,
  setDirectory,
  refs,
  include,
  addLinks,
  cover,
  art,
  illustrate,
}: Props) {
  const linkLabel =
    refs.length === 1 ? 'Link to ' + title(refs[0].path) : 'Link ' + refs.length + ' source notes'
  return (
    <div className="draft-tools">
      <label className="ai-directory" title={'Save to ' + (directory || vault)}>
        <Folder size={14} />
        <span>{directory || vault}</span>
        <ChevronDown size={12} />
        <select
          aria-label="Save to"
          value={directory}
          onChange={(e) => setDirectory(e.target.value)}
        >
          {folders.map((p) => (
            <option key={p} value={p}>
              {p || vault + ' · root'}
            </option>
          ))}
        </select>
      </label>
      {cover && (
        <IconButton
          icon={Image}
          size={16}
          label="Use template cover"
          aria-pressed={art}
          onClick={() => illustrate(!art)}
        />
      )}
      {refs.length > 0 && (
        <button
          type="button"
          className="draft-ref"
          aria-pressed={include}
          aria-label={linkLabel}
          title={linkLabel}
          onClick={() => addLinks(!include)}
        >
          <Link2 size={16} />
          <span>Link</span>
        </button>
      )}
    </div>
  )
}
