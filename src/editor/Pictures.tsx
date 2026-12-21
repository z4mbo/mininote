import type { Editor } from '@tiptap/core'
import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { Check, ChevronLeft, ChevronRight, Minus, PencilLine, Plus, X } from 'lucide-react'
import { basename } from '../core/paths'
import { picture } from '../core/assets'
import { Dialog, IconButton } from '../ui'
import { imageAttrs } from './insertImage'
import './pictures.css'

export type Photo = { pos: number; src: string }
type Frame = { pos: number; path: string; caption: string; raw: string }
type Point = { x: number; y: number }
type Props = {
  editor: Editor
  start: Photo
  read: (path: string) => Promise<Blob | undefined>
  close: () => void
}
const origin = { x: 0, y: 0, zoom: 1 }
function distance(a: Point, b: Point) {
  return Math.hypot(a.x - b.x, a.y - b.y)
}
function center(a: Point, b?: Point) {
  return b ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } : a
}
function frames(editor: Editor) {
  const list: Frame[] = []
  editor.state.doc.descendants((node, pos) => {
    const { path, raw, caption } = node.attrs
    if (
      node.type.name === 'vaultImage' &&
      picture.test(path) &&
      !/^(?:[a-z][a-z\d+.-]*:|\/)/i.test(path)
    )
      list.push({ pos, path, raw, caption: caption ?? '' })
  })
  return list
}
export function Pictures({ editor, start, read, close }: Props) {
  const [images] = useState(() => frames(editor))
  const [index, show] = useState(() =>
    Math.max(
      0,
      images.findIndex((n) => n.pos === start.pos),
    ),
  )
  const frame = images[index]
  const [loaded, setLoaded] = useState({ src: start.src, pos: start.pos })
  const [failed, fail] = useState(false)
  const [edit, describe] = useState<string>()
  const viewport = useRef<HTMLDivElement>(null)
  const image = useRef<HTMLImageElement>(null)
  const readFile = useRef(read)
  readFile.current = read
  const transform = useRef(origin)
  const [percent, display] = useState(100)
  const pointers = useRef(new Map<number, Point>())
  const gesture = useRef<{ start: Point; at: Point; distance: number; moved: boolean } | undefined>(
    undefined,
  )

  function place(zoom: number, x: number, y: number, smooth = false) {
    const box = viewport.current
    const node = image.current
    if (!box || !node) return
    const limitX = Math.max(0, (node.offsetWidth * zoom - box.clientWidth) / 2)
    const limitY = Math.max(0, (node.offsetHeight * zoom - box.clientHeight) / 2)
    x = Math.min(limitX, Math.max(-limitX, x))
    y = Math.min(limitY, Math.max(-limitY, y))
    transform.current = { zoom, x, y }
    node.style.transitionDuration = smooth ? '240ms' : '0ms'
    node.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0) scale(' + zoom + ')'
    display(Math.round(100 * zoom))
  }
  function scale(value: number, point?: Point, smooth = true) {
    const bounds = viewport.current?.getBoundingClientRect()
    if (!bounds) return
    const { x, y, zoom } = transform.current
    const level = Math.min(6, Math.max(1, value))
    const dx = point ? point.x - bounds.left - bounds.width / 2 : 0
    const dy = point ? point.y - bounds.top - bounds.height / 2 : 0
    place(level, dx + ((x - dx) * level) / zoom, dy + ((y - dy) * level) / zoom, smooth)
  }
  function turn(step: number) {
    if (images.length < 2 || edit !== undefined) return
    transform.current = origin
    pointers.current.clear()
    display(100)
    fail(false)
    show((i) => (i + step + images.length) % images.length)
  }
  useEffect(() => {
    const box = viewport.current
    const adjust = () => scale(transform.current.zoom, undefined, false)
    const wheel = (event: WheelEvent) => {
      event.preventDefault()
      scale(transform.current.zoom * Math.exp(-event.deltaY * 0.002), event, false)
    }
    box?.addEventListener('wheel', wheel, { passive: false })
    window.addEventListener('resize', adjust)
    return () => {
      box?.removeEventListener('wheel', wheel)
      window.removeEventListener('resize', adjust)
    }
  }, [])
  useEffect(() => {
    if (!frame) return
    let disposed = false,
      url = ''
    void readFile
      .current(frame.path)
      .then((blob) => {
        if (!blob) throw Error('Missing image')
        if (disposed) return
        url = URL.createObjectURL(blob)
        setLoaded({ src: url, pos: frame.pos })
      })
      .catch(() => {
        if (!disposed) fail(true)
      })
    return () => {
      disposed = true
      if (url) URL.revokeObjectURL(url)
    }
  }, [frame])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (edit !== undefined) return
      if (e.key === 'ArrowRight') turn(1)
      else if (e.key === 'ArrowLeft') turn(-1)
      else if (e.key === '0') scale(1)
      else if (e.key === '+' || e.key === '=') scale(transform.current.zoom * 1.35)
      else if (e.key === '-') scale(transform.current.zoom / 1.35)
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })

  function begin(e: PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    pointers.current.set(e.pointerId, e.nativeEvent)
    const [a, b] = pointers.current.values()
    const at = center(a, b)
    gesture.current = { start: at, at, distance: b ? distance(a, b) : 0, moved: !!b }
  }
  function move(e: PointerEvent<HTMLDivElement>) {
    const g = gesture.current
    if (!g || !pointers.current.has(e.pointerId)) return
    pointers.current.set(e.pointerId, e.nativeEvent)
    const [a, b] = pointers.current.values()
    const at = center(a, b)
    if (distance(g.start, at) > 5) g.moved = true
    if (b) {
      const size = distance(a, b)
      if (g.distance > 0) scale((transform.current.zoom * size) / g.distance, at, false)
      g.distance = size
    }
    const { x, y, zoom } = transform.current
    if (zoom > 1) place(zoom, x + at.x - g.at.x, y + at.y - g.at.y)
    g.at = at
  }
  function finish(e: PointerEvent<HTMLDivElement>) {
    const g = gesture.current
    if (!pointers.current.delete(e.pointerId) || !g) return
    const [first] = pointers.current.values()
    if (first) {
      g.at = first
      g.distance = 0
      return
    }
    gesture.current = undefined
    const delta = e.clientX - g.start.x
    if (e.type === 'pointercancel') return
    if (!g.moved) scale(transform.current.zoom === 1 ? 2 : 1, e.nativeEvent)
    else if (
      percent === 100 &&
      Math.abs(delta) > 58 &&
      Math.abs(delta) > Math.abs(e.clientY - g.start.y)
    )
      turn(delta > 0 ? -1 : 1)
  }

  if (!frame) return null
  const label =
    frame.caption && !/^\d+(?:x\d+)?$/.test(frame.caption) ? frame.caption : basename(frame.path)
  const editable =
    editor.isEditable &&
    /^!\[[^\]\n]*\]\((?:\.\.\/)*Attachments\/mn-[a-f0-9]{64}\.webp\)$/.test(frame.raw)
  const alt = edit?.trim().replace(/[\[\]\\\r\n]/g, ' ') ?? ''
  function save() {
    const node = editor.state.doc.nodeAt(frame.pos)
    if (node?.type.name === 'vaultImage' && node.attrs.raw === frame.raw && alt) {
      editor.view.dispatch(
        editor.state.tr.setNodeMarkup(frame.pos, undefined, imageAttrs(frame.path, alt)),
      )
    }
    close()
  }
  return (
    <Dialog
      title={label}
      className="image-dialog"
      close={() => (edit === undefined ? close() : describe(undefined))}
    >
      <div
        className="picture-stage"
        ref={viewport}
        data-zoomed={percent !== 100}
        onPointerDown={begin}
        onPointerMove={move}
        onPointerUp={finish}
        onPointerCancel={finish}
      >
        {failed ? (
          <span role="alert">This image is unavailable.</span>
        ) : loaded.pos === frame.pos ? (
          <img
            key={frame.pos}
            ref={image}
            alt={label}
            src={loaded.src}
            draggable={false}
            onError={() => fail(true)}
          />
        ) : null}
      </div>
      <div className="picture-bar">
        <div className="picture-title" aria-live="polite">
          {edit !== undefined ? (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                save()
              }}
            >
              <input
                autoFocus
                aria-label="Image description"
                placeholder="Describe this image"
                maxLength={150}
                value={edit}
                onChange={(e) => describe(e.target.value)}
              />
              <IconButton icon={Check} type="submit" label="Save description" disabled={!alt} />
              <IconButton icon={X} label="Cancel description" onClick={() => describe(undefined)} />
            </form>
          ) : (
            <>
              <span>{label}</span>
              {editable && (
                <IconButton
                  icon={PencilLine}
                  label="Edit description"
                  size={15}
                  onClick={() => describe(label)}
                />
              )}
            </>
          )}
        </div>
        {images.length > 1 && edit === undefined && (
          <div className="picture-nav">
            <IconButton icon={ChevronLeft} label="Previous image" onClick={() => turn(-1)} />
            <span>
              {index + 1} / {images.length}
            </span>
            <IconButton icon={ChevronRight} label="Next image" onClick={() => turn(1)} />
          </div>
        )}
        <div className="picture-zoom">
          <IconButton
            icon={Minus}
            label="Zoom out"
            disabled={percent === 100}
            onClick={() => scale(transform.current.zoom / 1.35)}
          />
          <button aria-label="Fit to window" onClick={() => scale(1)}>
            {percent}%
          </button>
          <IconButton
            icon={Plus}
            label="Zoom in"
            disabled={percent >= 600}
            onClick={() => scale(transform.current.zoom * 1.35)}
          />
        </div>
      </div>
    </Dialog>
  )
}
