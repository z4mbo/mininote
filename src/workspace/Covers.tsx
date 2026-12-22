import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  ArrowDown,
  ArrowUpRight,
  Check,
  Image,
  LoaderCircle,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import {
  collection,
  coverUrl,
  localCover,
  prints,
  original,
  washes,
  wallpapers,
  uploadCover,
  saveCover,
  type Painting,
} from '../core/covers'
import { storage } from '../core/db'
import { desktop } from '../core/disk'
import type { Note } from '../core/model'
import { title } from '../core/paths'
import { Dialog, external, IconButton } from '../ui'
import { message } from '../core/store'
import type { WorkspaceActions } from './types'
import './covers.css'

export function Artwork({ id, thumb = false, y }: { id: string; thumb?: boolean; y?: number }) {
  const [custom, setCustom] = useState<{ id: string; url: string }>()
  useEffect(() => {
    if (!localCover(id)) return
    let active = true,
      url = ''
    void storage
      .image(id)
      .then((blob) => {
        if (!active || !blob) return
        url = URL.createObjectURL(blob)
        setCustom({ url, id })
      })
      .catch(() => {})
    return () => {
      active = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [id])
  if (washes.some((w) => w.id === id))
    return (
      <div className={'wash-pigment color-' + id} aria-hidden="true">
        <i />
        <b />
      </div>
    )
  const path = coverUrl(id, thumb) ?? (custom?.id === id ? custom.url : null)
  return path ? (
    <img
      key={id}
      // The web build adds this lighter copy. A phone and a plain screen need no more.
      // It comes before src, or Safari fetches both.
      srcSet={
        path === '/kyoto.webp' && !desktop
          ? '/site/spring-wide.webp 1584w, /kyoto.webp 2172w'
          : undefined
      }
      sizes="100vw"
      src={path}
      alt=""
      decoding="async"
      loading={thumb ? 'lazy' : 'eager'}
      style={y == null ? undefined : { objectPosition: '50% ' + y + '%' }}
    />
  ) : null
}

type Result = { id: string; resolution: string }
type Section = 'Studio' | 'Museum' | 'Yours' | 'Wallhaven'
function Grid({
  works,
  id,
  select,
}: {
  works: Painting[]
  id?: string
  select: (n: Painting) => void
}) {
  return (
    <div className="covers-grid">
      {works.map((n) => (
        <button
          type="button"
          className="cover-tile"
          key={n.id}
          aria-pressed={id === n.id}
          title={n.label + (n.artist ? ' · ' + n.artist : '')}
          onClick={() => select(n)}
        >
          <Artwork id={n.id} thumb />
          <span>{n.label}</span>
          {id === n.id && (
            <i>
              <Check size={14} />
            </i>
          )}
        </button>
      ))}
    </div>
  )
}
function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="cover-group">
      <h3>{label}</h3>
      {children}
    </div>
  )
}

export function Covers({ book, note, show }: { note: Note } & WorkspaceActions) {
  const { vault, notes } = book.state()
  const [section, browse] = useState<Section>('Studio')
  const [current, select] = useState<string | undefined>(note.cover)
  const [y, position] = useState<number | undefined>(note.coverY)
  const [mine, gallery] = useState<Painting[]>([])
  const [error, warn] = useState('')
  const [loading, busy] = useState('')
  const [query, write] = useState('Japanese landscape')
  const [results, found] = useState<Result[]>()
  const [page, setPage] = useState(1)
  const [more, setMore] = useState(false)
  const [lastQuery, remember] = useState('')
  const [filter, search] = useState('')
  const upload = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const controller = useRef<AbortController | null>(null)
  const name = 'art:' + vault.id
  const id = current ?? 'kyoto'
  const work = collection.find((n) => n.id === current) ?? mine.find((n) => n.id === current)
  const close = () => show(null)
  function pick(n: Painting) {
    select(n.id)
    position(undefined)
    warn('')
  }
  function tab(s: Section) {
    browse(s)
    warn('')
    list.current?.scrollTo(0, 0)
  }
  useEffect(() => {
    void storage
      .get<Painting[]>(name)
      .then((items) => {
        const entries = items ?? []
        const seen = new Set(entries.map((n) => n.id))
        const synced: Painting[] = []
        for (const n of notes) {
          if (n.cover && localCover(n.cover) && !seen.has(n.cover)) {
            seen.add(n.cover)
            synced.push({ id: n.cover, label: title(n.path) })
          }
        }
        gallery([...synced, ...entries])
      })
      .catch((e) => warn(message(e)))
    return () => controller.current?.abort()
  }, [name])
  async function keep(n: Painting) {
    if (controller.current?.signal.aborted) return
    const next = [n, ...mine.filter((a) => a.id !== n.id)]
    await storage.set(name, next)
    gallery(next)
    pick(n)
  }
  async function file(f: File) {
    warn('')
    busy('upload')
    try {
      await keep({ id: await uploadCover(f), label: f.name.replace(/\.[^.]+$/, '') })
      tab('Yours')
    } catch (e) {
      warn(message(e))
    } finally {
      busy('')
    }
  }
  async function get(url: string) {
    controller.current?.abort()
    const c = new AbortController()
    controller.current = c
    const r = await fetch(url, {
      signal: c.signal,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    })
    if (!r.ok)
      throw new Error(
        r.status === 429
          ? 'Wallhaven is busy. Please wait a minute and try again.'
          : r.status === 400
            ? 'Use a shorter search with letters and numbers.'
            : 'Couldn’t load that image or search. Try another one.',
      )
    return r
  }
  async function online(text: string, n = 1) {
    if (!text.trim()) return
    warn('')
    busy('search')
    try {
      const r = await get(
        wallpapers + '?' + new URLSearchParams({ q: text.trim(), page: String(n) }),
      )
      const data = await r.json()
      if (!Array.isArray(data.items))
        throw new Error('Online wallpapers are unavailable. Try a local cover.')
      const safe = data.items.filter((r: Result) => /^[a-z0-9]{6}$/.test(r.id))
      found(n === 1 ? safe : [...(results ?? []), ...safe])
      setPage(n)
      setMore(data.more)
      remember(text)
    } catch (e) {
      warn(message(e))
    } finally {
      busy('')
    }
  }
  async function pickRemote(item: Result) {
    warn('')
    busy(item.id)
    try {
      const r = await get(wallpapers + '?id=' + item.id)
      const blob = await r.blob()
      if (blob.type !== 'image/webp') throw new Error('This wallpaper is unavailable.')
      await keep({
        id: await saveCover(blob),
        label: 'Wallhaven · ' + item.id,
        source: 'https://wallhaven.cc/w/' + item.id,
      })
    } catch (e) {
      warn(message(e))
    } finally {
      busy('')
    }
  }
  function apply() {
    if (!current) return
    book.cover(note, current, y)
    close()
  }
  const filtered = prints.filter((n) =>
    [n.name, n.artist, n.label].join(' ').toLowerCase().includes(filter.trim().toLowerCase()),
  )
  const render = (works: Painting[]) => <Grid works={works} id={current} select={pick} />
  const top = y ?? (id === 'kyoto' ? 12 : id === 'great-wave' ? 10 : id === 'ink' ? 55 : 46)
  const drag = useRef<{ start: number; value: number } | undefined>(undefined)
  return (
    <Dialog title="Choose a cover" close={close} className="cover-studio">
      <div
        className={'cover-sample ' + id}
        onPointerDown={(e) => {
          drag.current = { start: e.clientY, value: top }
          e.currentTarget.setPointerCapture(e.pointerId)
        }}
        onPointerMove={(e) => {
          if (drag.current) {
            select(id)
            position(
              Math.round(
                Math.min(
                  100,
                  Math.max(0, drag.current.value + (drag.current.start - e.clientY) * 0.66),
                ),
              ),
            )
          }
        }}
        onPointerUp={() => {
          drag.current = undefined
        }}
        onPointerCancel={() => {
          drag.current = undefined
        }}
      >
        <Artwork id={id} y={top} />
        <strong>{title(note.path)}</strong>
      </div>
      <div className="cover-credit">
        {work?.source ? (
          <button title={work.name} onClick={() => void external(work.source!)}>
            {work.artist ?? work.label}
            <ArrowUpRight size={12} />
          </button>
        ) : (
          <span>{work?.label ?? 'Preview'}</span>
        )}
        {!washes.some((n) => n.id === id) && (
          <label>
            Position
            <input
              aria-label="Cover position"
              type="range"
              min="0"
              max="100"
              value={top}
              onChange={(e) => {
                select(id)
                position(Number(e.target.value))
              }}
            />
          </label>
        )}
      </div>
      <div className="cover-sections">
        {(['Studio', 'Museum', 'Yours', 'Wallhaven'] as const).map((s) => (
          <button type="button" key={s} onClick={() => tab(s)} aria-pressed={s === section}>
            {s}
          </button>
        ))}
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
          ref={upload}
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) void file(f)
            e.target.value = ''
          }}
        />
        <button
          type="button"
          disabled={!!loading}
          onClick={() => upload.current?.click()}
          aria-label="Upload a cover"
          title="Upload a cover"
        >
          <Upload size={15} />
          <span>Upload</span>
        </button>
      </div>
      <div
        ref={list}
        className="cover-browser"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault()
          const f = e.dataTransfer.files[0]
          if (f && !loading) void file(f)
        }}
      >
        {section === 'Studio' ? (
          <>
            <Group label="Landscapes">{render(original)}</Group>
            <Group label="Moving color">{render(washes)}</Group>
            <Group label="From the museum">{render([prints[0], prints[13], prints[16]])}</Group>
          </>
        ) : section === 'Museum' ? (
          <>
            <div className="cover-search">
              <Search size={16} />
              <input
                aria-label="Search art"
                placeholder="Search art or artist…"
                value={filter}
                onChange={(e) => search(e.target.value)}
              />
              {filter && (
                <IconButton icon={X} size={15} label="Clear filter" onClick={() => search('')} />
              )}
            </div>
            <Group label="Art Institute of Chicago · Open access">
              {filtered.length ? (
                render(filtered)
              ) : (
                <p>No artwork found. Try a different artist.</p>
              )}
            </Group>
          </>
        ) : section === 'Yours' ? (
          <>
            <button
              className="upload-hint"
              type="button"
              disabled={!!loading}
              onClick={() => upload.current?.click()}
            >
              <Image size={20} />
              <span>
                Drop an image or choose a file
                <small>JPG, PNG, GIF, WebP or AVIF · Up to 25 MB</small>
              </span>
            </button>
            {mine.length > 0 && <Group label="In this vault">{render(mine)}</Group>}
          </>
        ) : (
          <>
            <form
              className="cover-search"
              onSubmit={(e) => {
                e.preventDefault()
                void online(query)
              }}
            >
              <Search size={16} />
              <input
                value={query}
                maxLength={60}
                aria-label="Search Wallhaven"
                placeholder="Mountains, Kyoto, ocean…"
                onChange={(e) => write(e.target.value)}
              />
              <button type="submit" disabled={!!loading || !query.trim()}>
                Search
              </button>
            </form>
            <p>
              Wallhaven receives your search and thumbnail requests. Only general, safe-for-work
              results are shown. Choose images you have permission to use.
            </p>
            {results?.length === 0 && <p>No results. Try a different search.</p>}
            <div className="covers-grid">
              {results?.map((n) => (
                <button
                  type="button"
                  disabled={!!loading}
                  className="cover-tile"
                  key={n.id}
                  onClick={() => void pickRemote(n)}
                >
                  <img
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    alt=""
                    src={'https://th.wallhaven.cc/small/' + n.id.slice(0, 2) + '/' + n.id + '.jpg'}
                  />
                  <span>{n.resolution}</span>
                  {loading === n.id && (
                    <i>
                      <LoaderCircle size={14} className="spinning" />
                    </i>
                  )}
                </button>
              ))}
            </div>
            {more && (
              <button
                className="button quiet"
                disabled={!!loading}
                onClick={() => online(lastQuery, page + 1)}
              >
                <ArrowDown />
                Load more
              </button>
            )}
          </>
        )}
      </div>
      {error && (
        <p className="danger" role="alert">
          {error}
        </p>
      )}
      <div className="form-end">
        {note.cover && (
          <button
            className="button quiet"
            onClick={() => {
              book.cover(note, undefined)
              close()
            }}
          >
            <Trash2 />
            Remove
          </button>
        )}
        {loading && <LoaderCircle className="spinning" size={16} />}
        <button className="button primary" disabled={!current || !!loading} onClick={apply}>
          <Check />
          Use cover
        </button>
      </div>
    </Dialog>
  )
}
