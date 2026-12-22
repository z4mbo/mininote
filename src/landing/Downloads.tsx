import { useEffectEvent, useEffect, useRef, useState, type CSSProperties } from 'react'
import {
  ArrowDownToLine,
  ArrowLeft,
  ArrowUpRight,
  Check,
  ChevronDown,
  Copy,
  FileCheck2,
  FileSearch,
  FileWarning,
  FileX2,
  Loader,
} from 'lucide-react'
import { Brand, Dialog } from '../ui'
import { type Build, type Release, desktopOS, releases, matchInstaller } from './releases'
import { repo } from './Library'
import './downloads.css'

const editions = {
  dmg: ['seba', '#27485a'],
  exe: ['summit', '#733126'],
  AppImage: ['satta', '#185659'],
  deb: ['kiyomizu', '#934625'],
} as const
const format = (build: Build) => build.file.split('.').pop() as keyof typeof editions
const buildName = (build: Build) => build.name + ' · ' + build.detail

function Edition({
  build,
  version,
  checking,
}: {
  build?: Build
  version?: string
  checking: boolean
}) {
  const name = build ? format(build) : 'exe'
  const [art, cloth] = editions[name]
  return (
    <div
      className={'edition ' + (checking ? 'turn' : '')}
      aria-hidden="true"
      style={{ '--cloth': cloth } as CSSProperties}
    >
      <div className="edition-book">
        <div className="edition-tail" />
        <div className="edition-pages" />
        <div className="edition-cover">
          <Brand />
          <div className="edition-plate">
            <img src={'/art/' + art + '-small.webp'} alt="" key={art} />
          </div>
          <div className="edition-imprint">
            <span>Desktop</span>
            <span>{version}</span>
          </div>
          <div className="edition-elastic" />
        </div>
      </div>
    </div>
  )
}

function FileMark({ build }: { build: Build }) {
  const suffix = format(build)
  return (
    <svg
      className="file-mark"
      width="36"
      height="40"
      viewBox="0 0 36 40"
      aria-hidden="true"
      style={{ color: editions[suffix][1] }}
    >
      <path
        d="M5.5 30V5a2.5 2.5 0 0 1 2.5-2.5h15.5l8 8V35A2.5 2.5 0 0 1 29 37.5H8A2.5 2.5 0 0 1 5.5 35Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      <path
        d="M23.5 2.5v5.7a2.3 2.3 0 0 0 2.3 2.3h5.7"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.2"
      />
      <rect x="1" y="18" width="27" height="13" rx="2.3" fill="currentColor" />
      <text x="14.5" y="27.25" textAnchor="middle" fill="#fff" fontSize="8.2" fontWeight="680">
        {suffix === 'AppImage' ? 'APP' : suffix.toUpperCase()}
      </text>
    </svg>
  )
}

function PublishedHash({ build }: { build: Build }) {
  const [copy, setCopy] = useState<'ready' | 'copied' | 'select'>('ready')
  const code = useRef<HTMLElement>(null)
  useEffect(() => {
    if (copy === 'ready') return
    const reset = setTimeout(() => setCopy('ready'), 2800)
    return () => clearTimeout(reset)
  }, [copy])
  const copyHash = async () => {
    try {
      await navigator.clipboard.writeText(build.sha256)
      setCopy('copied')
    } catch {
      if (code.current) {
        const range = document.createRange()
        range.selectNodeContents(code.current)
        const selection = window.getSelection()
        selection?.removeAllRanges()
        selection?.addRange(range)
        setCopy('select')
      }
    }
  }
  return (
    <div className="published-hash">
      <strong>{buildName(build)}</strong>
      <button
        type="button"
        onClick={copyHash}
        aria-label={(copy === 'copied' ? 'Copied' : 'Copy') + ' SHA-256 for ' + buildName(build)}
      >
        {copy === 'copied' ? <Check size={15} /> : <Copy size={15} />}{' '}
        {copy === 'copied' ? 'Copied' : 'Copy'}
      </button>
      <code ref={code}>{build.sha256}</code>
      <span role="status" className="sr-only">
        {copy === 'copied'
          ? 'Checksum copied'
          : copy === 'select'
            ? 'Checksum selected. Use your device’s Copy command.'
            : ''}
      </span>
    </div>
  )
}

type Result =
  { state: 'idle' | 'busy' | 'missing' | 'failed' | 'many' } | { state: 'found'; build: Build }

function CheckFile({
  release,
  check,
  result,
}: {
  release: Release
  check: (files: FileList | null) => void
  result: Result
}) {
  const input = useRef<HTMLInputElement>(null)
  const available = !!globalThis.crypto?.subtle
  const touch = matchMedia('(pointer:coarse),(max-width:700px)').matches
  const state = result.state
  const StatusIcon =
    state === 'busy'
      ? Loader
      : state === 'found'
        ? FileCheck2
        : state === 'missing'
          ? FileX2
          : state === 'idle'
            ? FileSearch
            : FileWarning
  const label =
    result.state === 'found'
      ? 'Matches Mininote ' + release.version
      : state === 'missing'
        ? 'No match for ' + release.version
        : state === 'failed'
          ? 'Couldn’t read this file'
          : state === 'many'
            ? 'Choose one installer'
            : state === 'busy'
              ? 'Comparing files…'
              : touch
                ? 'Choose an installer'
                : 'Drop an installer here'
  return (
    <div className="file-check">
      <p>
        Compare your installer with the published SHA-256 checksums. The file stays on this device.
      </p>
      {available ? (
        <>
          <input
            ref={input}
            hidden
            type="file"
            onChange={(event) => {
              void check(event.currentTarget.files)
              event.currentTarget.value = ''
            }}
          />
          <button
            className={'check-target ' + state}
            type="button"
            aria-disabled={state === 'busy'}
            onClick={() => {
              if (state !== 'busy') input.current?.click()
            }}
          >
            <StatusIcon size={29} className={state === 'busy' ? 'spinning' : ''} />
            <strong>{label}</strong>
            {state === 'busy' ? null : (
              <span>
                {state === 'idle'
                  ? touch
                    ? 'Browse files'
                    : 'Choose a file'
                  : 'Check another file'}
              </span>
            )}
          </button>
          <div className="check-result" role="status">
            <span className="sr-only">{label}</span>
            {result.state === 'found' ? (
              <p>
                {buildName(result.build)}
                <br />
                This build is unsigned.
              </p>
            ) : state === 'missing' ? (
              <p>
                This file differs from every installer in this release. Download a fresh copy before
                installing.
              </p>
            ) : state === 'failed' ? (
              <p>Try selecting it again or compare the checksum below.</p>
            ) : (
              <p>
                These builds are unsigned. A match confirms that the file contents are identical.
              </p>
            )}
          </div>
        </>
      ) : (
        <p className="check-result">
          The browser needs HTTPS to check a file. You can compare the published values below.
        </p>
      )}
      <details className="hash-list" open={!available || undefined}>
        <summary>
          Published checksums <ChevronDown size={16} />
        </summary>
        {release.builds.map((build) => (
          <PublishedHash key={build.file} build={build} />
        ))}
      </details>
    </div>
  )
}
export default function Downloads({ close }: { close: () => void }) {
  const [release, setRelease] = useState<Release | null>()
  const [retry, again] = useState(0)
  const [checking, verify] = useState(false)
  const [art, change] = useState<Build>()
  const action = useRef<HTMLButtonElement>(null)
  const back = useRef<HTMLButtonElement>(null)
  const [result, set] = useState<Result>({ state: 'idle' })
  const [drag, dragging] = useState(false)
  const generation = useRef(0)
  async function check(files: FileList | null) {
    if (!release || !globalThis.crypto?.subtle || !files || result.state === 'busy') return
    const id = ++generation.current
    if (!checking) showCheck(true)
    if (files.length !== 1) {
      set({ state: 'many' })
      return
    }
    set({ state: 'busy' })
    try {
      const build = await matchInstaller(files[0], release)
      if (generation.current !== id) return
      if (build) {
        set({ state: 'found', build })
        change(build)
      } else set({ state: 'missing' })
    } catch {
      if (generation.current === id) set({ state: 'failed' })
    }
  }
  // An installer can land on the jacket or the list. Suppress the browser's
  // default navigation even when the drop misses the dialog.
  const acceptDrop = useEffectEvent((event: DragEvent) => {
    const data = event.dataTransfer
    if (!data || !Array.from(data.types).includes('Files')) return
    event.preventDefault()
    const inside = event.target instanceof Element && event.target.closest('dialog.downloads')
    if (event.type === 'drop') {
      dragging(false)
      if (inside) void check(data.files)
    } else {
      const accepts =
        !!inside && !!release && !!globalThis.crypto?.subtle && result.state !== 'busy'
      data.dropEffect = accepts ? 'copy' : 'none'
      dragging(accepts)
    }
  })
  useEffect(() => {
    function leave(event: DragEvent) {
      if (!event.relatedTarget) dragging(false)
    }
    document.addEventListener('dragover', acceptDrop)
    document.addEventListener('drop', acceptDrop)
    document.addEventListener('dragleave', leave)
    return () => {
      document.removeEventListener('dragover', acceptDrop)
      document.removeEventListener('drop', acceptDrop)
      document.removeEventListener('dragleave', leave)
    }
  }, [])
  useEffect(() => {
    const request = new AbortController()
    const timer = setTimeout(() => request.abort(), 9000)
    let active = true
    void releases(request.signal).then((result) => {
      clearTimeout(timer)
      if (!active) return
      const platform = desktopOS(navigator.userAgent, navigator.maxTouchPoints)
      result?.builds.sort((a, b) => Number(b.os === platform) - Number(a.os === platform))
      setRelease(result ?? null)
    })
    return () => {
      active = false
      clearTimeout(timer)
      request.abort()
    }
  }, [retry])

  function showCheck(next: boolean) {
    if (!next) {
      generation.current++
      set({ state: 'idle' })
    }
    verify(next)
    requestAnimationFrame(() => {
      const node = next ? back.current : action.current
      if (!node) return
      const wrap = node.closest('dialog')
      if (wrap) wrap.scrollTop = 0
      node.focus({ preventScroll: true })
    })
  }
  return (
    <Dialog
      title={checking ? 'Check a download' : 'Download Mininote'}
      close={close}
      className={'downloads' + (checking ? ' checking' : '') + (drag ? ' receiving' : '')}
    >
      <Edition build={art ?? release?.builds[0]} version={release?.version} checking={checking} />
      <div className="download-options">
        {checking && release ? (
          <>
            <button ref={back} className="back-to-list" onClick={() => showCheck(false)}>
              <ArrowLeft size={15} />
              Downloads
            </button>
            <CheckFile release={release} result={result} check={check} />
          </>
        ) : (
          <>
            {release ? (
              <>
                <div className="release-version">
                  <a
                    href={repo + '/releases/tag/v' + release.version}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Desktop preview {release.version} <ArrowUpRight size={13} />
                  </a>
                  <span>Unsigned</span>
                </div>
                <div className="build-list">
                  {release.builds.map((build) => (
                    <div className="download-row" key={build.file}>
                      <a
                        href={repo + '/releases/download/v' + release.version + '/' + build.file}
                        download
                        onPointerEnter={() => change(build)}
                        onFocus={() => change(build)}
                      >
                        <FileMark build={build} />
                        <span className="build-info">
                          <strong>{build.name}</strong>
                          <small>{build.detail}</small>
                        </span>
                        <span className="build-size">{(build.size / 1048576).toFixed(1)} MB</span>
                        <ArrowDownToLine size={17} />
                      </a>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <div role="status" className="build-loading">
                {release === undefined ? (
                  'Looking up desktop builds…'
                ) : (
                  <>
                    <p>
                      We couldn’t load the download list. Get the builds and checksums from{' '}
                      <a href={repo + '/releases'} target="_blank" rel="noreferrer">
                        GitHub <ArrowUpRight size={14} />
                      </a>{' '}
                      or try again.
                    </p>
                    <button
                      type="button"
                      className="button"
                      onClick={() => {
                        setRelease(undefined)
                        again((n) => n + 1)
                      }}
                    >
                      Try again
                    </button>
                  </>
                )}
              </div>
            )}
            <div className="download-footer">
              {release && (
                <button ref={action} type="button" onClick={() => showCheck(true)}>
                  <FileCheck2 size={16} />
                  {drag ? 'Drop to check' : 'Check a download'}
                </button>
              )}
              <a href="/app">
                Open web app <ArrowUpRight size={15} />
              </a>
            </div>
          </>
        )}
      </div>
    </Dialog>
  )
}
