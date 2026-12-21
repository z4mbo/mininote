import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  ChevronRight,
  Download,
  FileText,
  LockKeyhole,
  RefreshCw,
  Square,
  X,
} from 'lucide-react'
import type { Note } from '../core/model'
import { title } from '../core/paths'
import { save } from '../core/transfer'
import { message } from '../core/store'
import { IconButton, mod } from '../ui'
import {
  compile,
  installed,
  prepareEngine,
  removeEngine,
  downloadSize,
  type Failure,
} from './engine'
import { positions, type Index } from './coordinates'
import { Pdf } from './Pdf'
import './typeset.css'

type Preview = { bytes: ArrayBuffer; source: string; time: number; stamp: number; points: Index }

function Leaves() {
  return (
    <div className="print-sample" aria-hidden="true">
      <div />
      <div />
      <div>
        <span>∫</span>
        <i />
        <i />
        <i />
        <i />
        <i />
      </div>
    </div>
  )
}

export default function Typeset({
  note,
  close,
  jump,
  notify,
}: {
  note: Note
  close: () => void
  jump: (line: number) => void
  notify: (msg: string) => void
}) {
  const [ready, setReady] = useState<boolean>()
  const [running, run] = useState(false)
  const [progress, setProgress] = useState(0)
  const [preview, finished] = useState<Preview>()
  const [error, warn] = useState<Failure>()
  const task = useRef<AbortController | null>(null)
  const [preferences, details] = useState(false)
  const stale = !!preview && preview.source !== note.text
  const size = Math.round(downloadSize / 1e6)
  useEffect(() => {
    let mounted = true
    void installed()
      .then((value) => {
        if (mounted) setReady(value)
      })
      .catch(() => {
        if (mounted) setReady(false)
      })
    return () => {
      mounted = false
      task.current?.abort()
      task.current = null
    }
  }, [])
  async function typeset(install = false) {
    if (task.current || (!install && !ready)) return
    const controller = (task.current = new AbortController())
    const { signal } = controller
    run(true)
    setProgress(0)
    warn(undefined)
    details(false)
    try {
      const cached = await prepareEngine(install, signal, (value) => {
        if (!signal.aborted) setProgress(value)
      })
      if (signal.aborted) return
      setReady(true)
      const result = await compile(note.text, cached, signal)
      if (signal.aborted) return
      if (result.error) warn(result.error)
      else
        finished({
          source: note.text,
          bytes: result.pdf,
          time: result.time,
          stamp: Date.now(),
          points: positions(result.sync),
        })
    } catch (error) {
      if (!signal.aborted) {
        warn({ message: message(error) })
        const status = await installed().catch(() => false)
        if (!signal.aborted) setReady(status)
      }
    } finally {
      if (task.current === controller) {
        task.current = null
        run(false)
        controller.abort()
      }
    }
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        !e.defaultPrevented &&
        e.key === 'Enter' &&
        (e.ctrlKey || e.metaKey) &&
        !document.querySelector('dialog[open]')
      ) {
        e.preventDefault()
        void typeset()
      }
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  })
  async function exportPDF() {
    if (!preview) return
    try {
      if (await save(title(note.path) + '.pdf', new Uint8Array(preview.bytes), 'application/pdf'))
        notify('PDF exported')
    } catch (e) {
      notify(message(e))
    }
  }
  return (
    <aside aria-label="Typeset LaTeX" className="typeset">
      <header>
        <button
          className="print-info"
          aria-expanded={preferences}
          title="Engine details"
          disabled={running}
          onClick={() => details(!preferences)}
        >
          <span>pdfLaTeX</span>
          <ChevronRight size={13} />
        </button>
        {ready && !running && (
          <button
            className="print-action"
            title={'Typeset · ' + mod + 'Enter'}
            onClick={() => void typeset()}
          >
            <RefreshCw size={14} />
            {preview ? 'Recompile' : 'Compile'}
          </button>
        )}
        {running && (
          <button className="print-action" onClick={() => task.current?.abort()}>
            <Square size={13} />
            Stop
          </button>
        )}
        {preview && (
          <IconButton
            icon={Download}
            label="Download PDF"
            disabled={running || stale}
            onClick={() => void exportPDF()}
          />
        )}
        <IconButton icon={X} label="Close PDF" onClick={close} />
      </header>
      {preferences && (
        <section className="print-settings">
          <p>
            TeX Live 2026 · Siglum 0.2.2
            <br />
            Single documents with the included math, graphics and typography packages. No external
            files or shell commands.
          </p>
          {ready && (
            <button
              onClick={async () => {
                try {
                  await removeEngine()
                  setReady(false)
                  details(false)
                  finished(undefined)
                  warn(undefined)
                  notify('Removed the offline engine')
                } catch (e) {
                  notify(message(e))
                }
              }}
            >
              Remove offline engine · {size} MB
            </button>
          )}
        </section>
      )}
      {error && (
        <section className="print-failure" role="alert">
          {error.line && (
            <button onClick={() => jump(error.line!)}>
              Go to line {error.line} <ArrowRight size={14} />
            </button>
          )}
          <p>{error.message}</p>
          {error.details && (
            <details>
              <summary>Compiler log</summary>
              <pre>{error.details}</pre>
            </details>
          )}
        </section>
      )}
      {preview ? (
        <Pdf
          key={preview.stamp}
          bytes={preview.bytes}
          points={preview.points}
          jump={stale ? undefined : jump}
        />
      ) : (
        <div className="print-empty">
          <Leaves />
          <h2>{running ? (ready ? 'Setting type…' : 'Getting LaTeX…') : 'From source to paper'}</h2>
          {running ? (
            <div className="print-progress">
              <span style={{ width: Math.round((progress / downloadSize) * 100) + '%' }} />
            </div>
          ) : ready === undefined ? (
            <p>Checking this device…</p>
          ) : ready ? (
            <>
              <p>
                Compile this document on your device. Press {mod}Enter after an edit to refresh the
                PDF.
              </p>
              <button className="button primary" onClick={() => void typeset()}>
                <FileText />
                Typeset PDF
              </button>
            </>
          ) : (
            <>
              <p>
                Download pdfLaTeX from Siglum once. Then typeset this file on your device, even
                offline.
              </p>
              <button className="button primary" onClick={() => void typeset(true)}>
                <Download />
                Download &amp; compile · {size} MB
              </button>
            </>
          )}
          <span>
            <LockKeyhole size={13} />
            Your source stays here
          </span>
        </div>
      )}
      {preview && (
        <footer role="status">
          {running
            ? 'Setting type…'
            : stale
              ? 'Edited since the last compile'
              : error
                ? 'Last successful preview'
                : 'Typeset locally · ' + (preview.time / 1000).toFixed(1) + ' s'}
        </footer>
      )}
    </aside>
  )
}
