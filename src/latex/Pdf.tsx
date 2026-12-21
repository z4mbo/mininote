import { useEffect, useRef, useState } from 'react'
import { lineAt, type Index } from './coordinates'
import { ChevronLeft, ChevronRight, Minus, Plus, ScanText, File } from 'lucide-react'
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { IconButton } from '../ui'

// The canvas is a visual preview only. Trim the empty margins in reading
// mode and preserve the original bytes for download and source positions.
function area(canvas: HTMLCanvasElement, fit: boolean) {
  const w = canvas.width,
    h = canvas.height
  const full = { x: 0, y: 0, width: w, height: h }
  if (!fit || w < 20 || h < 20) return full
  const pixels = canvas.getContext('2d')!.getImageData(0, 0, w, h).data
  let left = w,
    right = 0,
    top = h,
    bottom = 0
  for (let y = 0; y < h; y += 2)
    for (let x = 0; x < w; x += 2) {
      const i = 4 * (w * y + x)
      if (pixels[i] > 235 && pixels[i + 1] > 235 && pixels[i + 2] > 235) continue
      left = Math.min(x, left)
      right = Math.max(x, right)
      top = Math.min(y, top)
      bottom = Math.max(y, bottom)
    }
  if (left > right || top > bottom) return full
  const gutter = Math.floor(w * 0.046)
  left = Math.max(0, Math.min(left - gutter, Math.round(w * 0.22)))
  right = Math.min(w, Math.max(right + gutter, Math.round(w * 0.78)))
  top = Math.max(0, top - gutter)
  bottom = Math.min(h, bottom + gutter)
  return { x: left, y: top, width: right - left, height: bottom - top }
}

export function Pdf({
  bytes,
  points,
  jump,
}: {
  bytes: ArrayBuffer
  points: Index
  jump?: (line: number) => void
}) {
  const [trim, fit] = useState(true)
  const [hover, mark] = useState<number>()
  const reveal = useRef(jump)
  reveal.current = jump
  const [doc, setDoc] = useState<PDFDocumentProxy>()
  const [page, go] = useState(1)
  const [zoom, setZoom] = useState(1)
  const [error, warn] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let closed = false
    let release: (() => void) | undefined
    void Promise.all([
      import('pdfjs-dist'),
      fetch(workerUrl).then(async (r) => {
        if (!r.ok) throw Error('Missing PDF renderer')
        return r.arrayBuffer()
      }),
    ])
      .then(async ([pdfjs, source]) => {
        if (closed) return
        const local = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }))
        pdfjs.GlobalWorkerOptions.workerSrc = local
        const task = pdfjs.getDocument({
          data: bytes.slice(0),
          disableStream: true,
          disableAutoFetch: true,
          disableRange: true,
          enableXfa: false,
          useWasm: false,
          useWorkerFetch: false,
          maxImageSize: 16_000_000,
          stopAtErrors: true,
        })
        release = () =>
          void task
            .destroy()
            .catch(() => {})
            .finally(() => URL.revokeObjectURL(local))
        const pdf = await task.promise
        if (!closed) setDoc(pdf)
      })
      .catch(() => {
        if (!closed) warn(true)
      })
    return () => {
      closed = true
      release?.()
    }
  }, [bytes])
  useEffect(() => {
    const el = ref.current
    if (!doc || !el) return
    let cancelled = false
    let job: RenderTask | undefined
    const render = async () => {
      const leaf = await doc.getPage(page)
      if (cancelled) return
      const view = leaf.getViewport({ scale: 1 })
      if (!(view.width > 0 && view.height > 0)) throw Error()
      const scale = Math.min(2.4 * zoom, 2800 / Math.max(view.width, view.height))
      const viewport = leaf.getViewport({ scale })
      const raw = document.createElement('canvas')
      raw.height = Math.ceil(viewport.height)
      raw.width = Math.ceil(viewport.width)
      job = leaf.render({ canvas: raw, viewport, background: '#fff' })
      await job.promise
      if (cancelled) return
      const crop = area(raw, trim)
      const canvas = document.createElement('canvas')
      canvas.width = crop.width
      canvas.height = crop.height
      const context = canvas.getContext('2d')!
      context.drawImage(raw, crop.x, crop.y, crop.width, crop.height, 0, 0, crop.width, crop.height)
      const coords = points.get(page)
      if (coords?.length) {
        function where(e: MouseEvent) {
          const rect = canvas.getBoundingClientRect()
          return lineAt(
            coords!,
            (((e.clientX - rect.x) * crop.width) / rect.width + crop.x) / scale,
            (((e.clientY - rect.y) * crop.height) / rect.height + crop.y) / scale,
          )?.line
        }
        canvas.onpointermove = (e) => {
          if (cancelled) return
          const line = reveal.current ? where(e) : undefined
          canvas.style.cursor = line ? 'pointer' : 'auto'
          mark(line)
        }
        canvas.onpointerleave = () => mark(undefined)
        canvas.onclick = (e) => {
          const line = where(e)
          if (!cancelled && line) reveal.current?.(line)
        }
      }
      canvas.setAttribute('role', 'img')
      canvas.setAttribute('aria-label', 'PDF page ' + page + ' of ' + doc.numPages)
      canvas.style.width = String(zoom * 100) + '%'
      mark(undefined)
      el.replaceChildren(canvas)
      el.scrollTo(0, 0)
    }
    void render().catch(() => {
      if (!cancelled) warn(true)
    })
    return () => {
      cancelled = true
      job?.cancel()
    }
  }, [doc, page, zoom, trim, points])
  if (error) return <p className="print-error">Preview unavailable. Download the PDF to read it.</p>
  return (
    <div className="print-pages">
      <div
        className="print-sheet"
        ref={ref}
        tabIndex={0}
        aria-label="PDF preview"
        role="region"
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight' && doc && page < doc.numPages) go(page + 1)
          if (e.key === 'ArrowLeft' && page > 1) go(page - 1)
        }}
      />
      <div className="print-pagination">
        <IconButton
          icon={trim ? File : ScanText}
          label={trim ? 'Show full paper' : 'Fit text'}
          onClick={() => {
            fit(!trim)
            setZoom(1)
          }}
        />
        <i />
        <IconButton
          icon={ChevronLeft}
          label="Previous PDF page"
          onClick={() => go(page - 1)}
          disabled={page <= 1}
        />
        <span aria-live="polite">{doc ? page + ' / ' + doc.numPages : 'Loading…'}</span>
        <IconButton
          icon={ChevronRight}
          label="Next PDF page"
          onClick={() => go(page + 1)}
          disabled={!doc || page >= doc.numPages}
        />
        <i />
        <IconButton
          icon={Minus}
          label="Zoom PDF out"
          onClick={() => setZoom(zoom - 0.25)}
          disabled={zoom <= 0.5}
        />
        <button onClick={() => setZoom(1)} title="Fit page width">
          {Math.round(zoom * 100)}%
        </button>
        <IconButton
          icon={Plus}
          label="Zoom PDF in"
          onClick={() => setZoom(zoom + 0.25)}
          disabled={zoom >= 3}
        />
      </div>
      {jump && hover && (
        <span className="print-line" aria-hidden="true">
          Line {hover}
        </span>
      )}
    </div>
  )
}
