import { SourceInk } from '../latex/SourceInk'
import { useSync } from '../sync/controller'
import { SyncDialog } from '../sync/SyncDialog'
import { Artwork } from './Covers'
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ChangeEvent,
} from 'react'
import { flushSync } from 'react-dom'
import type { Editor } from '@tiptap/core'
import { Selection as EditorSelection } from '@tiptap/pm/state'
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Check,
  Cloud,
  CodeXml,
  CookingPot,
  Copy,
  Download,
  Ellipsis,
  FileText,
  FolderInput,
  FolderOpen,
  GraduationCap,
  History,
  ImagePlus,
  LayoutTemplate,
  ListTree,
  Maximize2,
  Minimize2,
  RefreshCw,
  Settings2,
  Share,
  SquarePen,
  Star,
  Trash2,
} from 'lucide-react'
import { Corners } from './Corners'
import { prepareOffline } from './Offline'
import { useSlide, type Side } from './useSlide'
import { dailyPlan, readDay } from '../core/days'
import { starterFor } from '../core/starters'
import { asRecipe } from '../cook/recipe'
import { parseDeck } from '../study/decks'
import type { PassageSelection } from '../ai/evidence'
import { locate, type Passage } from '../ai/passage'
import type { Task } from '../ai/tasks'
import { Blocks } from '../editor/Blocks'
import { sourceRecommended } from '../editor/extensions'
import { desktop } from '../core/disk'
import { linkIndex } from '../core/links'
import { wordsIn, type Note } from '../core/model'
import { message, Notebook } from '../core/store'
import { title, isTex, dirname, basename, cleanTitle } from '../core/paths'
import { exportNote, exportVault } from '../core/transfer'
import { Action, IconButton, Popover, external, leaves, mod, usePreference } from '../ui'
import { hold } from './hold'
import { lateWords } from './late'
import { Guard, optional, type Part } from './optional'
import { seek, clearMatch, revealQuote, revealSection } from './seek'
import { quotedText, type PassageNote } from '../core/quotes'
import { Sidebar } from './Sidebar'
import { NewNote } from './NewNote'
import type { Command } from './commands'
import { Search } from './Search'
import { Panels } from './Panels'
import { defaults, type Preferences, type Panel } from './types'
import './workspace.css'
import './menu.css'
import './writing.css'
import './library.css'
const Passages = optional('Saved passages', 'Passages', () => import('./Passages'))
const Clipping = optional('Save a passage', 'Clipping', () => import('./Clipping'))
const Outline = optional('Outline', 'Outline', () => import('./Outline'))
const Discover = optional('Related notes', 'Discover', () => import('./Discover'))
const Cooking = optional('Cooking mode', 'Cooking', () => import('../cook/Cooking'))
const Calendar = optional('Calendar', 'Calendar', () => import('./Calendar'))
const Typeset = optional('Typeset PDF', 'Typeset', () => import('../latex/Typeset'))
const ShareDialog = optional('Share', 'ShareDialog', () => import('../share/ShareDialog'))
const Study = optional('Study', 'Study', () => import('../study/Study'))
const Assistant = optional('Assistant', 'Assistant', () => import('../ai/Assistant'))
const Graph = optional('Graph', 'Graph', () => import('./Graph'))
const panels: Partial<Record<Panel, Part>> = {
  passages: Passages,
  discover: Discover,
  cook: Cooking,
  calendar: Calendar,
  share: ShareDialog,
}

type Asked = {
  selection: string
  highlight?: Range
  initial?: Task
  trail?: string[]
  pair?: string
  vaultSearch?: number
  clippings?: PassageSelection
  passage?: Passage | null
  selectedSource?: string
  quiet?: boolean
}
// Waits for the text, then for a quiet moment. Returns a way to call it off.
function whenQuiet(run: () => void, wait: number) {
  let timer: ReturnType<typeof setTimeout>
  let off = false
  const start = () => off || run()
  void document.fonts.ready.then(() => {
    if (off) return
    timer = setTimeout(
      () => ('requestIdleCallback' in window ? requestIdleCallback(start) : start()),
      wait,
    )
  })
  return () => {
    off = true
    clearTimeout(timer)
  }
}

const device = desktop ? 'on this device' : 'in this browser, on this device'
const edited = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'long' })

function Source({
  note,
  edit,
  spellcheck,
}: {
  note: Note
  edit: (text: string) => void
  spellcheck: boolean
}) {
  const area = useRef<HTMLTextAreaElement>(null)
  function resize() {
    const a = area.current!
    a.style.height = 'auto'
    a.style.height = a.scrollHeight + 'px'
  }
  useLayoutEffect(() => {
    resize()
    let width = area.current!.clientWidth
    let frame = 0
    const observer = new ResizeObserver(() => {
      if (area.current && area.current.clientWidth !== width) {
        width = area.current.clientWidth
        cancelAnimationFrame(frame)
        frame = requestAnimationFrame(() => {
          if (area.current) resize()
        })
      }
    })
    observer.observe(area.current!)
    void document.fonts.ready.then(() => {
      if (area.current) resize()
    })
    return () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [])
  const ink =
    isTex(note.path) && note.text.length < 80000 && note.text.split('\n', 1501).length < 1501
  const field = (
    <textarea
      className="source"
      ref={area}
      aria-label={isTex(note.path) ? 'LaTeX source' : 'Markdown source'}
      defaultValue={note.text}
      onChange={(e: ChangeEvent<HTMLTextAreaElement>) => {
        resize()
        const value = e.target.value
        edit(note.text.includes('\r\n') ? value.replaceAll('\n', '\r\n') : value)
      }}
      placeholder={isTex(note.path) ? 'Write LaTeX…' : 'Write Markdown…'}
      spellCheck={!isTex(note.path) && spellcheck}
    />
  )
  return (
    <div className={ink ? 'source-layer' : 'plain-source'}>
      {field}
      {ink && <SourceInk value={note.text} />}
    </div>
  )
}

export default function Workspace({ book }: { book: Notebook }) {
  const state = useSyncExternalStore(book.subscribe, book.state)
  const { vault, notes, active, rev, busy, error, warning, isDetached } = state
  const demo = book.demo
  const [late] = useState(() => lateWords(book))
  useEffect(() => book.watchTabs(), [book])
  const sync = useSync(book, vault)
  const finishSync = useRef(sync.finish)
  useLayoutEffect(() => {
    finishSync.current = sync.finish
  }, [sync.finish])
  const note = notes.find((n) => n.id === active && !n.trashed)
  const [graph, setGraph] = useState(false)
  const [ai, setAI] = useState<Asked | null>(null)
  const [shelf, setShelf] = useState(false)
  const [study, setStudy] = useState<string | null>(null)
  const [writing, setWriting] = useState(false)
  const hasStudy = study !== null
  const isSet = note && parseDeck(note.text)
  const [outline, setOutline] = useState(false)
  const [focus, setFocus] = useState(false)
  const [menu, setMenu] = useState(false)
  const [destination, setDestination] = useState<string>()
  const [proposed, suggestName] = useState('')
  const [dailyDate, setDailyDate] = useState<Date>()
  // A visit that starts a note has its title field in the first frame, not another note.
  const [entry] = useState(() => new URLSearchParams(demo ? '' : location.search))
  const [starter, setStarter] = useState<string | undefined>(
    () => starterFor(entry.get('template'))?.slug,
  )
  const [panel, setPanel] = useState<Panel | null>(entry.get('new') === '1' ? 'newNote' : null)
  const [quote, setQuote] = useState<PassageNote>()
  const [resumeReading, resume] = useState<PassageSelection>()
  const [readingId, nextReading] = useState(0)
  const [toast, setToast] = useState<{
    text: string
    noteId?: string
    long?: boolean
    opening?: boolean
  }>()
  const [sourceOverride, setSourceOverride] = useState<{ id: string; enabled: boolean } | null>(
    null,
  )
  const [stored, savePrefs] = usePreference<Preferences>(
    demo ? 'demoPreferences' : 'preferences',
    defaults,
  )
  const prefs = { ...defaults, ...stored }
  const [back, setBack] = useState<string[]>([])
  const [forward, setForward] = useState<string[]>([])
  const root = useRef<HTMLDivElement>(null)
  const paper = useRef<HTMLDivElement>(null)
  const reached = useRef(0)
  // Whether a person or the app is moving the page.
  const byHand = useRef(true)
  const headline = useRef<HTMLTextAreaElement>(null)
  const editor = useRef<Editor | null>(null)
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const awaited = useRef<{ part: Part; slow: ReturnType<typeof setTimeout> }>(undefined)
  const autoFocus = useRef<string | null>(null)
  const [initialSource, setInitialSource] = useState(() => ({
    id: note?.id,
    enabled: note ? sourceRecommended(note.text) : false,
  }))
  const tex = note && isTex(note.path)
  const [typeset, print] = useState<string>()
  // Focus mode covers the assistant and keeps what it has made.
  const held = ai && note ? { ai, note } : null
  const reading = focus ? null : held
  // Hold the closing assistant in place while the page slides back over it.
  const lastHeld = useRef(held)
  const [settled, settle] = useState(true)
  useLayoutEffect(() => {
    if (held) lastHeld.current = held
  })
  useEffect(() => {
    if (held) {
      settle(false)
      return
    }
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    const timer = setTimeout(() => settle(true), still ? 0 : 520)
    return () => clearTimeout(timer)
  }, [!held])
  const companion = held ?? (settled ? null : lastHeld.current)
  const width = () => root.current?.offsetWidth ?? 0
  // Both leaves fit beside a readable page from 1280px. Below 1000px one
  // leaf covers most of the screen, so choosing a note returns to the page.
  function tuck(below: number) {
    if (width() < below) setShelf(false)
  }
  // How many leaves fit beside the page. In a window made smaller, one goes.
  const [room, setRoom] = useState(2)
  useLayoutEffect(() => {
    const measure = () => setRoom(width() < 1000 ? 0 : width() < 1280 ? 1 : 2)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(root.current!)
    return () => observer.disconnect()
  }, [])
  useLayoutEffect(() => {
    if (room < 2 && ai) setShelf(false)
  }, [room])
  // A covered sheet is out of reach for the keyboard as well as for the eye.
  const covered = room === 0 && !focus && (shelf || !!reading)
  useLayoutEffect(() => {
    root.current!.removeAttribute('data-reading')
  }, [covered, graph, hasStudy])
  const printing = tex && typeset === note?.id && !ai && !focus && !outline && !hasStudy && !graph
  useSlide(root, {
    notes: shelf,
    ai: !!reading,
    hasAI: !!note && !graph && !hasStudy,
    still: focus || !!panel || outline || !!printing || menu,
    show(side, open) {
      if (side === 'notes') return open ? openShelf() : setShelf(false)
      if (!open) {
        callOff()
        return setAI(null)
      }
      // Letting an open leaf fall back must not start it afresh.
      const next = ai ?? { ...captureSelection(), quiet: true }
      bring(Assistant, () => {
        setWriting(false)
        tuck(1280)
        setAI(next)
      })
    },
  })
  // Forgets the part that is on its way, or only the given one. Says whether it was.
  function callOff(part = awaited.current?.part) {
    if (!awaited.current || awaited.current.part !== part) return false
    clearTimeout(awaited.current.slow)
    awaited.current = undefined
    setToast((old) => (old?.opening ? undefined : old))
    return true
  }
  // Opens a part once it is here. Until then the page stays as it is, and also
  // when the part never comes. The last one asked for is the one that opens.
  function bring(part: Part, show: () => void) {
    callOff()
    if (part.ready()) return show()
    setMenu(false)
    const slow = setTimeout(() => {
      clearTimeout(toastTimer.current)
      setToast({ text: `Opening ${part.label}…`, opening: true })
    }, 400)
    const turn = { part, slow }
    awaited.current = turn
    part.load().then(
      () => {
        if (awaited.current !== turn) return
        callOff()
        show()
      },
      () => {
        if (awaited.current !== turn) return
        callOff()
        notify(
          `${part.label} could not open. Check your connection and try again.`,
          undefined,
          7200,
        )
      },
    )
  }
  const broke = (part: Part, close: () => void) => () => {
    close()
    notify(`${part.label} stopped working and was closed.`, undefined, 7200)
  }
  function typesetPage() {
    if (!tex || !note || callOff(Typeset)) return
    bring(Typeset, () => {
      setAI(null)
      setMenu(false)
      setFocus(false)
      setShelf(false)
      setOutline(false)
      setWriting(false)
      print(printing ? undefined : note.id)
    })
  }
  function jump(line: number) {
    const sheet = paper.current
    if (!sheet) return
    if (sheet.clientWidth === 0 || sheet.parentElement!.clientWidth < 900) print(undefined)
    requestAnimationFrame(() => {
      const area = sheet.querySelector<HTMLTextAreaElement>('textarea.source')
      if (!area) return
      const start = area.value.split('\n', line - 1).reduce((n, s) => n + s.length + 1, 0)
      const end = area.value.indexOf('\n', start)
      area.focus({ preventScroll: true })
      area.setSelectionRange(start, end < 0 ? area.value.length : end)
      const row = sheet.querySelector('[data-source-line="' + line + '"]')
      if (row && row.clientHeight) {
        row.scrollIntoView({ block: 'center', behavior: 'instant' })
        return
      }
      const at = area.getBoundingClientRect().top - sheet.getBoundingClientRect().top
      sheet.scrollBy({
        top:
          at +
          (line - 1) * parseFloat(getComputedStyle(area).lineHeight) -
          sheet.clientHeight * 0.35,
        behavior: 'instant',
      })
    })
  }
  const source =
    tex ||
    !!(note && sourceOverride?.id === note.id ? sourceOverride.enabled : initialSource.enabled)
  function captureSelection() {
    const ed = editor.current
    const raw = paper.current?.querySelector<HTMLTextAreaElement>('textarea.source')
    const selection = raw
      ? raw.value.slice(raw.selectionStart, raw.selectionEnd)
      : ed && !ed.isDestroyed
        ? ed.state.doc.textBetween(ed.state.selection.from, ed.state.selection.to, '\n\n')
        : ''
    const position = raw
      ? { before: raw.value.slice(0, raw.selectionStart), all: raw.value }
      : ed && !ed.isDestroyed && selection
        ? {
            before: ed.state.doc.textBetween(0, ed.state.selection.from, '\n\n'),
            all: ed.state.doc.textBetween(0, ed.state.doc.content.size, '\n\n'),
          }
        : undefined
    const passage = note && selection ? locate(note.text, selection, position) : undefined
    let highlight: Range | undefined
    if (!raw && selection && ed && !ed.isDestroyed) {
      const start = ed.view.domAtPos(ed.state.selection.from)
      const end = ed.view.domAtPos(ed.state.selection.to)
      highlight = document.createRange()
      highlight.setStart(start.node, start.offset)
      highlight.setEnd(end.node, end.offset)
      ed.view.dispatch(ed.state.tr.setMeta('selectionTools', 'hide'))
    }
    return { selection, highlight, passage, selectedSource: selection ? note?.text : undefined }
  }
  function keepPassage(captured = captureSelection()) {
    const { selection, selectedSource, passage } = captured
    if (!note || !selection.trim()) return notify('Select a passage first')
    if (selectedSource !== note.text) return notify('The note changed. Select the passage again.')
    const text = source
      ? selection
      : selection.replace(
          /\[\[([^\[\]\n|]+)(?:\|([^\]\n]+))?\]\]/g,
          (_, name: string, alias?: string) => alias ?? name,
        )
    if (!text.trim()) return notify('Select a passage with text')
    bring(Clipping, () => {
      setWriting(false)
      setMenu(false)
      setQuote({ source: note, text: text.trim(), from: passage?.from })
    })
  }
  function askAI(initial?: Task, asked?: Asked) {
    const captured = captureSelection()
    bring(Assistant, () => {
      setWriting(false)
      setStudy(null)
      setFocus(false)
      tuck(1280)
      setGraph(false)
      setMenu(false)
      setOutline(false)
      setAI(asked ?? { ...captured, initial: tex && initial === 'scan' ? undefined : initial })
    })
  }
  function toggleOutline() {
    if (callOff(Outline)) return
    bring(Outline, () => {
      setAI(null)
      setMenu(false)
      setWriting(false)
      setFocus(false)
      setOutline(!outline)
    })
  }
  // Where the caret was at the last shortcut. A corner that is pressed forgets it.
  const caret = useRef<HTMLElement>(undefined)
  // Focus goes back to the text it came from, or to the given place.
  function land(place: HTMLElement | null) {
    const text = caret.current
    if (!text?.isConnected || text.closest('[inert]')) {
      place?.focus({ preventScroll: true })
      // A corner that is only handed the focus keeps its label off the artwork.
      place?.classList.add('handed')
      place?.addEventListener('blur', () => place.classList.remove('handed'), { once: true })
    } else if (text.matches('.prose')) editor.current?.view.focus()
    else text.focus({ preventScroll: true })
  }
  // An empty notebook has no page to rest on, only a note to start.
  const rest = () =>
    paper.current?.querySelector<HTMLElement>('.empty-work .primary') ?? paper.current
  const corner = (side: Side) => root.current!.querySelector<HTMLElement>('.corner-' + side)
  // Focus leaves a closing leaf for the text, or for its corner.
  function leave(side: Side, close: () => void) {
    const at = document.activeElement
    const leaf = side === 'notes' ? '.sidebar' : '.assistant'
    const inside = at?.closest(leaf + ', .scrim, .corner-' + side)
    // The page beneath cannot take focus until it is uncovered.
    flushSync(close)
    // Safari leaves it on the body after a click on a corner.
    if (inside || at === document.body) land(corner(side))
  }
  function closeAI() {
    leave('ai', () => setAI(null))
  }
  function toggleAI() {
    if (ai && focus) {
      setAI({ ...ai, quiet: false })
      setFocus(false)
    } else if (ai) closeAI()
    // Pressed twice, it stays closed, also when it was still on its way.
    else if (!callOff(Assistant)) askAI()
  }
  // The assistant comes back from behind focus mode without taking the caret.
  function toggleFocus() {
    callOff()
    setAI((old) => old && { ...old, quiet: true })
    setGraph(false)
    setStudy(null)
    setFocus(!focus)
  }

  const ready = useCallback((ed: Editor | null) => {
    editor.current = ed
  }, [])
  function toggleSource() {
    if (!note || tex) return
    if (source && sourceRecommended(note.text)) {
      show('sourceWarning')
      return
    }
    switchSource()
  }
  function switchSource() {
    // Whoever was writing goes on writing, in the other view. The next key can
    // come before the next frame does.
    flushSync(() => {
      if (note) setSourceOverride({ id: note.id, enabled: !source })
      setMenu(false)
      // The page behind a warning takes no focus until it closes.
      setPanel(null)
    })
    if (caret.current)
      paper.current
        ?.querySelector<HTMLElement>('textarea.source, .prose')
        ?.focus({ preventScroll: true })
  }
  function show(next: Panel | null) {
    const place = () => {
      setWriting(false)
      setMenu(false)
      if (next !== 'passages') resume(undefined)
      setPanel(next)
    }
    const part = next && panels[next]
    if (part) {
      // No dialog stays in the way of a part that may take a while.
      if (!part.ready()) setPanel(null)
      bring(part, place)
    } else {
      callOff()
      place()
    }
  }
  function update(patch: Partial<Preferences>) {
    savePrefs({ ...prefs, ...patch })
  }
  function notify(text: string, noteId?: string, wait = noteId ? 7200 : 2800) {
    clearTimeout(toastTimer.current)
    // A warning of several lines stays for as long as it takes to read.
    const long = text.length > 80
    setToast({ text, noteId, long })
    const time = long ? text.length * 70 : wait
    toastTimer.current = setTimeout(() => setToast(undefined), time)
  }
  function safe(action: () => unknown) {
    try {
      void Promise.resolve(action()).catch((e) => {
        if (e?.name !== 'AbortError') notify(message(e))
      })
    } catch (e) {
      notify(message(e))
    }
  }
  function navigate(keepAI = false) {
    callOff()
    byHand.current = false
    print(undefined)
    setGraph(false)
    setAI((old) => (keepAI && old ? { selection: '', quiet: true } : null))
    setStudy(null)
    setWriting(false)
    const id = book.state().active
    if (active && id !== active) {
      setBack((old) => [...old.slice(-48), active])
      setForward([])
    }
    show(null)
    tuck(1000)
  }
  // Picking from the shelf keeps the assistant beside the new page.
  function browse(id: string) {
    if (id === active && !graph && !hasStudy) {
      tuck(1000)
      return
    }
    book.select(id)
    navigate(true)
  }
  function open(id: string, terms?: string[], keepAI = false) {
    book.select(id)
    navigate(keepAI)
    if (terms?.length)
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          if (paper.current && book.state().active === id) seek(paper.current, terms)
        }),
      )
  }
  useEffect(() => clearMatch, [active, rev])
  // The caret outlives an editor that is set up afresh for the same note.
  const writer = useRef<ReturnType<typeof hold>>(undefined)
  useLayoutEffect(() => {
    let last = book.state()
    return book.subscribe(() => {
      const [old, now] = [last, book.state()]
      last = now
      const text = ({ notes }: typeof now, id: string | null) =>
        notes.find((n) => n.id === id)?.text
      // A copy kept beside another tab's version goes on with the same words.
      if (now.rev !== rev && (now.active === active || text(now, now.active) === text(old, active)))
        writer.current ??= hold(paper.current!, editor.current)
    })
  }, [book, rev, active])
  useEffect(() => {
    writer.current?.(editor.current)
    writer.current = undefined
  }, [rev])
  function reveal(target: Note, heading: string | undefined, excerpt: string) {
    open(target.id)
    if (heading || excerpt) {
      let key = heading?.trim() ?? ''
      try {
        key = decodeURIComponent(key)
      } catch {
        /* literal title */
      }
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          const scroller = paper.current
          if (!scroller || book.state().active !== target.id) return
          if (excerpt && revealQuote(scroller, excerpt)) return
          if (key) revealSection(scroller, key, target)
        }),
      )
    }
  }
  function follow(value: string, kind: 'wiki' | 'md' = 'wiki') {
    const target = linkIndex(notes)(value, note?.path, kind)
    const [, heading] = value.split('#')
    if (target) {
      reveal(target, heading, kind === 'wiki' && note ? quotedText(note.text, value) : '')
      return
    }
    let path = value.split('#')[0].trim()
    try {
      path = decodeURIComponent(path)
    } catch {
      /* use literal text */
    }
    if (!path) return
    const day = kind === 'wiki' && readDay(path)
    if (day) {
      composeDay(day)
      return
    }
    const folder = dirname(path).replace(/^\/+|\/+$/g, '')
    create(
      folder && !folder.split('/').some((s) => s.startsWith('.')) ? folder : undefined,
      cleanTitle(basename(path)),
    )
  }
  function create(path?: string, proposal = '', preset?: string, date?: Date) {
    setDailyDate(date)
    setStarter(preset)
    suggestName(proposal)
    setDestination(path)
    show('newNote')
  }
  function created(id: string, untitled: boolean) {
    if (untitled) {
      autoFocus.current = id
      navigate()
      return
    }
    function write() {
      const body = paper.current?.querySelector<HTMLTextAreaElement>('textarea.source')
      if (body) body.focus()
      else if (editor.current && !editor.current.isDestroyed) {
        const { state, view } = editor.current
        view.dispatch(state.tr.setSelection(EditorSelection.atEnd(state.doc)).scrollIntoView())
        view.focus()
      }
    }
    // The first letters can follow Enter before the next frame does, so the page
    // is drawn and has the caret by the time this event ends.
    flushSync(navigate)
    write()
    const placed = () => document.activeElement?.closest('.paper')
    if (!placed())
      requestAnimationFrame(() => {
        // Never move an existing caret to the last cell of a new table.
        if (book.state().active === id && !placed() && !document.querySelector('dialog[open]'))
          write()
      })
  }
  function composeDay(date: Date) {
    const plan = dailyPlan(vault, notes, date)
    if (plan.match) {
      open(plan.match.id)
      return
    }
    create(plan.folder, plan.key, plan.preset, date)
  }
  function today() {
    const now = new Date()
    const plan = dailyPlan(vault, notes, now)
    if (plan.match) open(plan.match.id)
    else if (plan.fields.length || plan.missing) composeDay(now)
    else
      safe(() => {
        const entry = plan.create()
        book.addNotes([entry])
        created(entry.id, false)
      })
  }
  function moveHistory(previous: boolean) {
    const stack = previous ? back : forward
    const id = stack.findLast((i) => notes.some((n) => n.id === i && !n.trashed))
    if (!id) return
    if (previous) {
      setBack(stack.slice(0, stack.lastIndexOf(id)))
      if (active) setForward((f) => [...f, active])
    } else {
      setForward(stack.slice(0, stack.lastIndexOf(id)))
      if (active) setBack((b) => [...b, active])
    }
    book.select(id)
    forgetSelection()
  }
  // The passage in hand belongs to the note it came from.
  function forgetSelection() {
    callOff()
    setAI((old) => old && { selection: '', quiet: true })
  }
  function resizeTitle() {
    const el = headline.current
    if (!el) return
    el.style.height = '0px'
    el.style.height = el.scrollHeight + 'px'
  }

  useEffect(() => {
    if (demo && prefs.theme === 'system') return
    const query = matchMedia('(prefers-color-scheme: dark)')
    const update = () => {
      const { dataset } = document.documentElement
      // The page turns at once, so colours that fade would lag behind it unread.
      dataset.turning = ''
      dataset.theme = prefs.theme === 'system' ? (query.matches ? 'dark' : 'light') : prefs.theme
      // Reading a size applies the new colours now, while nothing may fade.
      void document.body.offsetWidth
      delete dataset.turning
    }
    update()
    query.addEventListener('change', update)
    return () => {
      query.removeEventListener('change', update)
      if (demo) delete document.documentElement.dataset.theme
    }
  }, [prefs.theme, demo])
  useLayoutEffect(() => {
    if (initialSource.id !== note?.id)
      setInitialSource({ id: note?.id, enabled: note ? sourceRecommended(note.text) : false })
    if (headline.current && note) {
      // Saved in mid-word, it keeps its caret and the space just typed.
      if (headline.current.value.trim() !== title(note.path))
        headline.current.value = title(note.path)
      resizeTitle()
      if (autoFocus.current === note.id) {
        headline.current.focus({ preventScroll: true })
        headline.current.select()
        autoFocus.current = null
      }
    }
  }, [note?.path, note?.id, initialSource.id])
  // Focus falls to nothing when what held it is gone or covered.
  const landed = useRef(false)
  useLayoutEffect(() => {
    const at = document.activeElement
    if (landed.current && !graph && !hasStudy && (at === document.body || at?.closest('[inert]')))
      land(covered ? corner(shelf ? 'notes' : 'ai') : rest())
    landed.current = true
  }, [active, graph, hasStudy, panel, focus, source, outline, printing, shelf, covered])
  const heading = graph ? 'Graph' : hasStudy ? 'Study' : note && title(note.path)
  useEffect(() => {
    if (!demo) document.title = heading ? heading + ' — Mininote' : 'Mininote'
  }, [heading, demo])
  useEffect(
    () =>
      whenQuiet(() => {
        for (const part of [Assistant, Graph, Study]) void part.load().catch(() => {})
      }, 300),
    [],
  )
  // The offline copy is a large download. It waits until the page has been
  // still for a while, or until somebody asks about it in Settings.
  const prepared = useRef(false)
  const settings = panel === 'settings'
  useEffect(() => {
    if (demo || prepared.current) return
    const prepare = () => {
      prepared.current = true
      void prepareOffline()
    }
    if (settings) return prepare()
    return whenQuiet(prepare, 5000)
  }, [demo, settings])
  useLayoutEffect(() => {
    paper.current?.scrollTo({ top: 0, behavior: 'instant' })
    setMenu(false)
    setSourceOverride((prev) => (prev?.id === active ? prev : null))
  }, [active])
  useEffect(() => {
    callOff()
    setBack([])
    setForward([])
    setShelf(false)
    setGraph(false)
    setAI(null)
    setStudy(null)
    setWriting(false)
  }, [vault.id])
  useLayoutEffect(() => {
    if (!headline.current) return
    let frame = 0
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(resizeTitle)
    })
    observer.observe(headline.current.parentElement!)
    void document.fonts.ready.then(resizeTitle)
    return () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [active, prefs.font])
  useEffect(() => {
    const prose = paper.current?.querySelector('.prose')
    prose?.setAttribute('spellcheck', String(prefs.spellcheck))
    // Lists and quotations lean the way the note is written.
    prose?.setAttribute('dir', 'auto')
  }, [active, rev, prefs.spellcheck, source])
  useEffect(() => {
    if (demo || desktop || (!error && !busy)) return
    const confirm = (event: BeforeUnloadEvent) => {
      if (!book.state().busy && !book.blocked) return
      event.preventDefault()
      event.returnValue = true
    }
    window.addEventListener('beforeunload', confirm)
    return () => window.removeEventListener('beforeunload', confirm)
  }, [book, busy, error, demo])
  // Before the words of an earlier visit are read back, so that their records
  // go as soon as they are saved.
  useEffect(() => (demo ? undefined : book.subscribe(late.release)), [book, demo, late])
  useEffect(() => {
    if (!demo) void late.recover()
  }, [demo, late, vault.id])
  useEffect(() => {
    if (demo) return
    // The database may not answer a page that is closing. What was written at
    // the last moment is put down where the next page finds it. A phone may
    // close a hidden page without another word.
    const leave = () => {
      void book.save()
      late.hold()
    }
    const hide = () => {
      if (document.visibilityState === 'hidden') leave()
    }
    const focusWindow = () => {
      if (book.state().vault.kind !== 'browser' && !book.state().isDetached) void book.refresh()
    }
    document.addEventListener('visibilitychange', hide)
    window.addEventListener('focus', focusWindow)
    window.addEventListener('pagehide', leave)
    window.addEventListener('beforeunload', leave)
    let unlisten: (() => void) | undefined
    let disposed = false,
      closing = false
    if (desktop)
      void import('@tauri-apps/api/window')
        .then(async ({ getCurrentWindow }) => {
          if (disposed) return
          const win = getCurrentWindow()
          const stop = await win.onCloseRequested(async (e) => {
            e.preventDefault()
            if (closing || disposed) return
            closing = true
            try {
              if (!(await book.prepareClose())) return
              await finishSync.current()
              if (!disposed && (await book.prepareClose())) await win.destroy()
            } catch (error) {
              book.warn(message(error))
            } finally {
              closing = false
            }
          })
          if (disposed) stop()
          else unlisten = stop
        })
        .catch((e) => book.warn(message(e)))
    return () => {
      disposed = true
      document.removeEventListener('visibilitychange', hide)
      window.removeEventListener('focus', focusWindow)
      window.removeEventListener('pagehide', leave)
      window.removeEventListener('beforeunload', leave)
      unlisten?.()
    }
  }, [book, demo, late])
  // Refresh shortcut state in the same commit that removes a modal. WebKit
  // can deliver the next keystroke before a passive effect has run.
  useLayoutEffect(() => {
    function key(e: KeyboardEvent) {
      if (demo && !root.current?.contains(document.activeElement)) return
      // The editor has already prevented an Escape that comes from the words.
      if (e.key === 'Escape' && !e.isComposing && callOff()) return
      if (e.defaultPrevented || e.isComposing || document.querySelector('dialog[open]')) return
      if (e.key === 'Escape') {
        setWriting(false)
        if (!panel) {
          if (focus) {
            setFocus(false)
            return
          }
          if (
            shelf &&
            (width() < 1000 || document.activeElement?.closest('.sidebar, .corner-notes'))
          ) {
            toggleShelf()
            return
          }
          if (hasStudy) {
            setStudy(null)
            return
          }
          // While writing beside it, Escape must not throw away what it made.
          if (ai && !document.activeElement?.closest('.paper')) {
            toggleAI()
            return
          }
          if (printing) {
            print(undefined)
            return
          }
          setOutline(false)
          setGraph(false)
        }
        return
      }
      if (panel || !(e.ctrlKey || e.metaKey)) return
      const at = document.activeElement
      if (at instanceof HTMLElement && at.closest('.paper')) caret.current = at
      const k = e.key.toLowerCase()
      const bracket = e.getModifierState('AltGraph')
        ? ''
        : e.code === 'BracketLeft' || k === '['
          ? '['
          : e.code === 'BracketRight' || k === ']'
            ? ']'
            : ''
      if (bracket && e.altKey) moveHistory(bracket === '[')
      else if (bracket === '[' || k === '\\') toggleShelf()
      else if (bracket === ']') {
        if (note) toggleAI()
      } else if (k === 'j' && e.shiftKey && note) {
        askAI(undefined, { selection: '', vaultSearch: Date.now() })
      } else if (k === 'j' && note) toggleAI()
      else if (
        e.code === 'KeyH' &&
        e.altKey &&
        !e.getModifierState('AltGraph') &&
        note &&
        !graph &&
        !hasStudy &&
        (e.target as Element)?.closest?.('.paper')
      )
        keepPassage()
      else if (e.code === 'KeyD' && e.altKey && !e.getModifierState('AltGraph')) show('calendar')
      else if (e.code === 'KeyS' && e.altKey && note && !desktop && !demo) show('share')
      else if (k === 'enter' && tex && !printing && !graph && !hasStudy && !ai) typesetPage()
      else if (k === 'p' && !e.altKey) show('commands')
      else if (k === 'k') show('search')
      else if (k === 's')
        void book.save().then((saved) => {
          if (saved)
            notify(
              demo
                ? 'Sample notebook'
                : book.state().isDetached
                  ? 'Saved to device cache'
                  : 'Saved',
            )
        })
      else if (
        e.code === 'KeyO' &&
        e.altKey &&
        !e.getModifierState('AltGraph') &&
        note &&
        !graph &&
        !hasStudy
      )
        toggleOutline()
      else if (k === 'g' && e.shiftKey && note && !tex) show('discover')
      else if (k === 'g') toggleGraph()
      else if (k === 'l' && e.shiftKey) showStudy()
      else if (k === 'm' && e.shiftKey) create()
      else if (k === 'e' && e.shiftKey) toggleSource()
      else if (k === 'f' && e.shiftKey) toggleFocus()
      else if (k === ',') show('settings')
      else return
      e.preventDefault()
    }
    // Resolve workspace shortcuts before the editor normalizes a shifted
    // character to its unshifted key (for example Shift+E to inline code).
    function shortcut(e: KeyboardEvent) {
      if (
        !(e.ctrlKey || e.metaKey) ||
        !(e.target instanceof Element) ||
        !e.target.closest('.paper .prose') ||
        (e.shiftKey && e.key.toLowerCase() === 'k')
      )
        return
      if (e.defaultPrevented) return
      key(e)
      if (e.defaultPrevented) e.stopPropagation()
    }
    document.addEventListener('keydown', shortcut, true)
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('keydown', shortcut, true)
      document.removeEventListener('keydown', key)
    }
  })
  function toggleGraph() {
    if (callOff(Graph)) return
    bring(Graph, () => {
      setStudy(null)
      setAI(null)
      tuck(1000)
      setMenu(false)
      setFocus(false)
      setWriting(false)
      setGraph((g) => !g)
    })
  }
  function showStudy(id = '') {
    bring(Study, () => {
      setStudy(id)
      setAI(null)
      tuck(1000)
      setMenu(false)
      setFocus(false)
      setWriting(false)
      setGraph(false)
    })
  }
  function execute({ target, preset }: Command) {
    show(null)
    tuck(1000)
    function writer() {
      setGraph(false)
      setStudy(null)
      setAI(null)
      setWriting(false)
      setFocus(false)
    }
    switch (target) {
      case 'new':
        create(undefined, '', preset)
        return
      case 'today':
        composeDay(new Date())
        return
      case 'graph':
        toggleGraph()
        return
      case 'study':
        showStudy()
        return
      case 'outline':
        bring(Outline, () => {
          writer()
          setOutline(!outline || graph || hasStudy)
        })
        return
      case 'focus':
        setGraph(false)
        setStudy(null)
        setOutline(false)
        print(undefined)
        toggleFocus()
        return
      case 'source':
        writer()
        toggleSource()
        return
      case 'pdf':
        bring(Typeset, () => {
          writer()
          typesetPage()
        })
        return
      case 'favorite':
        if (note) safe(() => book.favorite(note))
        return
      case 'export':
        if (note) safe(() => exportNote(note))
        return
      case 'library':
        openShelf()
        return
      case 'shared':
        safe(async () => {
          if (desktop) await external('https://mininote.imbored.fun/app/shared')
          else {
            await book.flush()
            if (book.blocked) throw Error('Save your changes before leaving this vault.')
            location.assign('/app/shared')
          }
        })
        return
      case 'recall':
        askAI(undefined, { selection: '', vaultSearch: Date.now() })
        return
      case 'ask':
      case 'flashcards':
      case 'quiz':
      case 'grammar':
      case 'scan':
      case 'create':
        askAI(target)
        return
      default:
        show(target)
    }
  }
  function turnBack() {
    callOff()
    setGraph(false)
    setStudy(null)
    tuck(1000)
  }
  function openShelf() {
    callOff()
    if (width() < 1280) setAI(null)
    setFocus(false)
    setShelf(true)
  }
  function toggleShelf() {
    setWriting(false)
    if (shelf && !focus) return leave('notes', () => setShelf(false))
    openShelf()
  }
  // Gives the note the title that was typed, if it can have it.
  function rename() {
    const input = headline.current
    const own = book.state().notes.find((n) => n.id === note?.id)
    if (!note || !own || !input || input.value === title(note.path)) return true
    let taken = true
    let name = title(note.path)
    try {
      book.rename(own, input.value)
      name = title(book.state().notes.find((n) => n.id === own.id)!.path)
    } catch (e) {
      notify(message(e))
      taken = false
    }
    // Whoever is still typing goes on from their own words.
    if (input !== document.activeElement) input.value = name
    resizeTitle()
    return taken
  }
  useLayoutEffect(() => {
    book.settle = rename
  })
  useEffect(() => {
    if (demo) return
    const params = new URLSearchParams(location.search)
    if (params.get('panel') === 'share' && note) show('share')
    if (params.get('panel') === 'sync') show('sync')
    if (params.get('panel') === 'calendar') show('calendar')
    if (params.get('panel') === 'graph') bring(Graph, () => setGraph(true))
    if (params.get('panel') === 'discover' && note) show('discover')
    if (params.get('panel') === 'study') showStudy()
    if (params.get('panel') === 'notes') openShelf()
    if (params.get('panel') === 'ai' && note) askAI()
    if (params.has('new') || params.has('panel')) window.history.replaceState(null, '', '/app')
  }, [book])
  const actions = { book, show, open, create, notify, safe }
  const style = {
    // Newsreader is drawn smaller on its body than Inter.
    '--editor-size': prefs.size * (prefs.font === 'serif' ? 1.19 : 1) + 'px',
    '--editor-font':
      prefs.font === 'serif'
        ? 'var(--display)'
        : prefs.font === 'mono'
          ? 'var(--mono)'
          : 'var(--sans)',
  } as CSSProperties
  const count = wordsIn(note?.text ?? '')
  const goToBody = () => {
    if (source) paper.current?.querySelector<HTMLTextAreaElement>('textarea.source')?.focus()
    else if (editor.current && !editor.current.isDestroyed) {
      editor.current.commands.setTextSelection(1)
      editor.current.view.focus()
    }
  }
  return (
    <div
      ref={root}
      className={
        'workspace desk ' +
        (demo ? 'demo ' : '') +
        (shelf && !focus ? 'with-notes ' : '') +
        (focus ? 'focus-mode ' : '') +
        (prefs.wide ? 'wide ' : '') +
        (writing && !menu && !panel && !ai && !shelf ? 'writing ' : '') +
        (reading ? 'with-ai ' : '')
      }
      style={style}
      onPointerMove={(e) => {
        if (
          writing &&
          e.pointerType === 'mouse' &&
          Math.abs(e.movementX) + Math.abs(e.movementY) > 1
        )
          setWriting(false)
      }}
      onPointerDown={() => {
        byHand.current = false
        if (writing) setWriting(false)
      }}
    >
      {!focus && (
        <Corners
          notes={shelf}
          ai={!!ai}
          empty={!note}
          back={graph || hasStudy ? turnBack : undefined}
          toggle={(side) => {
            caret.current = undefined
            if (side === 'notes') toggleShelf()
            else toggleAI()
          }}
        />
      )}
      {(shelf || reading) && !focus && (
        <button
          className="scrim"
          tabIndex={-1}
          onClick={() =>
            leave(shelf ? 'notes' : 'ai', () => {
              setShelf(false)
              setAI(null)
            })
          }
          aria-label="Back to the page"
        />
      )}
      <Sidebar
        key={vault.id}
        {...actions}
        state={state}
        open={browse}
        shown={shelf && !focus}
        alone={covered && shelf}
        today={today}
        place={graph ? 'Graph' : hasStudy ? 'Study' : 'Page'}
        go={(place) => {
          if (place === 'Page') turnBack()
          else if (place === 'Study') showStudy()
          else if (!graph) toggleGraph()
        }}
        syncLabel={demo ? 'Try Mininote' : sync.label}
        alert={!!vault.connection && sync.state.phase === 'error'}
      />
      {graph && (
        <Guard close={broke(Graph, () => setGraph(false))}>
          <Graph
            notes={notes}
            covered={covered}
            current={note}
            open={open}
            close={() => setGraph(false)}
            create={() => create()}
            suggest={tex ? undefined : () => show('discover')}
            link={(source, text) => book.applyDraft(source, text)}
            write={([first, ...rest]) => {
              open(first.id)
              bring(Assistant, () =>
                setAI({ initial: 'create', selection: '', trail: rest.map((n) => n.id) }),
              )
            }}
          />
        </Guard>
      )}
      {hasStudy && (
        <Guard close={broke(Study, () => setStudy(null))}>
          <Study
            {...actions}
            covered={covered}
            key={vault.id}
            initial={study}
            source={note}
            ask={askAI}
          />
        </Guard>
      )}
      <div role="main" className="work-area" inert={covered || graph || hasStudy}>
        {note && <h1 className="sr-only">{title(note.path)}</h1>}
        {focus && (
          <IconButton
            icon={Minimize2}
            label="Exit focus mode"
            className="exit-focus"
            onClick={() => setFocus(false)}
          />
        )}
        {(error || isDetached || warning) && (
          <div className="notice" role="status">
            <span>
              {error ||
                (isDetached ? 'Folder disconnected. Edits are saved in the local cache.' : warning)}
            </span>
            {error && !isDetached && vault.kind === 'browser' && (
              <button disabled={busy} onClick={() => void book.retrySave()}>
                {book.blocked ? 'Retry save' : 'Move progress'}
              </button>
            )}
            {(isDetached || error) && (
              <button
                onClick={() =>
                  safe(() =>
                    isDetached
                      ? book.reconnect()
                      : vault.kind === 'browser'
                        ? exportVault(book)
                        : book.refresh(),
                  )
                }
              >
                {isDetached
                  ? 'Reconnect'
                  : vault.kind === 'browser'
                    ? 'Export ZIP'
                    : book.blocked
                      ? 'Refresh'
                      : 'Move progress'}
              </button>
            )}
            {warning && !error && !isDetached && (
              <button onClick={() => book.warn()}>Dismiss</button>
            )}
          </div>
        )}
        <div className="document-shell">
          <div
            className="document-scroll"
            ref={paper}
            tabIndex={-1}
            onScroll={(e) => {
              // On a phone the corners lie over the text. They step aside
              // while somebody reads down the page.
              const { scrollTop: at, scrollHeight, clientHeight } = e.currentTarget
              const down = at > reached.current && at > 24 && at + clientHeight < scrollHeight - 24
              reached.current = at
              root.current?.toggleAttribute('data-reading', down && byHand.current)
            }}
            onWheel={() => (byHand.current = true)}
            onTouchMove={() => (byHand.current = true)}
            onKeyDown={() => (byHand.current = true)}
            onInput={() => {
              if (!demo && !shelf && !ai) setWriting(true)
            }}
          >
            {note?.cover && (
              <button
                className={'note-cover wash-cover ' + note.cover}
                onClick={() => show('cover')}
                aria-label="Change cover"
              >
                <Artwork
                  id={note.cover}
                  y={
                    note.coverY ??
                    (note.cover === 'kyoto' || note.cover === 'ink'
                      ? undefined
                      : note.cover === 'great-wave'
                        ? 10
                        : 46)
                  }
                />
                <span>
                  <ImagePlus size={14} />
                  Change cover
                </span>
              </button>
            )}
            {note ? (
              <article className={'paper ' + (note.cover ? 'has-cover' : '')} key={note.id}>
                {tex && !focus && (
                  <button
                    className="print-here"
                    onClick={typesetPage}
                    title={'Typeset PDF · ' + mod + 'Enter'}
                  >
                    <FileText size={15} />
                    {printing ? 'LaTeX source' : 'Typeset PDF'}
                    {!printing && <ArrowUpRight size={14} />}
                  </button>
                )}
                {isSet && (
                  <button className="practice-here" onClick={() => showStudy(note.id)}>
                    <GraduationCap size={16} />
                    Practice {isSet.kind === 'quiz' ? 'quiz' : 'flashcards'}
                  </button>
                )}
                <textarea
                  className="note-title"
                  ref={headline}
                  aria-label="Note title"
                  defaultValue={title(note.path)}
                  rows={1}
                  placeholder="Untitled"
                  maxLength={150}
                  onInput={resizeTitle}
                  onBlur={rename}
                  spellCheck={prefs.spellcheck}
                  onKeyDown={(e) => {
                    if (e.nativeEvent.isComposing) return
                    if (
                      e.key === 'Enter' ||
                      (e.key === 'ArrowDown' &&
                        e.currentTarget.selectionStart === e.currentTarget.value.length)
                    ) {
                      e.preventDefault()
                      goToBody()
                    }
                    if (e.key === 'Escape') {
                      // The first takes back what was typed, the next is the workspace's.
                      if (e.currentTarget.value !== title(note.path)) e.stopPropagation()
                      e.currentTarget.value = title(note.path)
                    }
                  }}
                />
                {!focus && (
                  <div className="byline">
                    <span>{dirname(note.path) || vault.name}</span>
                    <time dateTime={new Date(note.modified).toISOString()}>
                      {edited.format(note.modified)}
                    </time>
                    {count > 0 && <span>{Math.ceil(count / 215)} min read</span>}
                    <div className="menu-anchor">
                      <IconButton
                        icon={Ellipsis}
                        label="Note options"
                        aria-expanded={menu}
                        active={menu}
                        onClick={() => setMenu(!menu)}
                      />
                      {menu && (
                        <Popover className="note-menu" close={() => setMenu(false)}>
                          <div className="menu-file">
                            <div>
                              <strong>{title(note.path)}</strong>
                              <small>
                                {count} {count === 1 ? 'word' : 'words'}
                                {count > 0 && ', ' + Math.ceil(count / 215) + ' min read'}
                              </small>
                            </div>
                            {(back.length > 0 || forward.length > 0) && (
                              <div className="history-buttons">
                                <IconButton
                                  icon={ArrowLeft}
                                  label="Go back"
                                  size={16}
                                  disabled={!back.length}
                                  onClick={() => moveHistory(true)}
                                />
                                <IconButton
                                  icon={ArrowRight}
                                  label="Go forward"
                                  size={16}
                                  disabled={!forward.length}
                                  onClick={() => moveHistory(false)}
                                />
                              </div>
                            )}
                            {!demo && (
                              <IconButton
                                icon={Share}
                                label={desktop ? 'Shared workspaces on the web' : 'Share note'}
                                title={
                                  desktop
                                    ? 'Shared workspaces on the web'
                                    : 'Share note · ' + mod + 'Alt+S'
                                }
                                onClick={() =>
                                  desktop
                                    ? safe(() =>
                                        external('https://mininote.imbored.fun/app/shared'),
                                      )
                                    : show('share')
                                }
                              />
                            )}
                            <IconButton
                              icon={Star}
                              className={note.favorite ? 'starred' : ''}
                              label={note.favorite ? 'Remove favorite' : 'Add favorite'}
                              onClick={() => book.favorite(note)}
                            />
                          </div>
                          {!tex && asRecipe(note.text) && (
                            <Action
                              icon={CookingPot}
                              className="start-cooking"
                              onClick={() => show('cook')}
                            >
                              Cook this recipe
                            </Action>
                          )}
                          <div className="menu-quick">
                            <button
                              aria-label={note.cover ? 'Change cover' : 'Add cover'}
                              onClick={() => show('cover')}
                            >
                              {note.cover ? (
                                <span className="mini-cover">
                                  <Artwork id={note.cover} thumb />
                                </span>
                              ) : (
                                <ImagePlus />
                              )}
                              Cover
                            </button>
                            {!tex && (
                              <button
                                aria-label={source ? 'Edit as blocks' : 'Markdown source'}
                                title={mod + '⇧E'}
                                onClick={toggleSource}
                              >
                                {source ? <BookOpen /> : <CodeXml />}
                                {source ? 'Blocks' : 'Source'}
                              </button>
                            )}
                            {tex && (
                              <button aria-label="Preview PDF" onClick={typesetPage}>
                                <FileText />
                                PDF
                              </button>
                            )}
                            <button
                              aria-label="Outline and backlinks"
                              aria-pressed={outline}
                              onClick={toggleOutline}
                            >
                              <ListTree />
                              Outline
                            </button>
                            <button
                              aria-label="Focus mode"
                              onClick={() => {
                                toggleFocus()
                                setMenu(false)
                              }}
                            >
                              <Maximize2 />
                              Focus
                            </button>
                          </div>
                          <div className="menu-manage">
                            <Action icon={FolderInput} onClick={() => show('move')}>
                              Move to…
                            </Action>
                            <Action
                              icon={Copy}
                              onClick={() => {
                                safe(() => open(book.duplicate(note)))
                                setMenu(false)
                              }}
                            >
                              Duplicate
                            </Action>
                            <Action
                              icon={LayoutTemplate}
                              onClick={() => show('saveTemplate')}
                              aria-label="Save as template"
                            >
                              Template
                            </Action>
                            <Action icon={History} onClick={() => show(demo ? 'demo' : 'history')}>
                              Version history
                            </Action>
                            <Action
                              icon={Download}
                              onClick={() => {
                                safe(() => exportNote(note))
                                setMenu(false)
                              }}
                              aria-label={tex ? 'Export LaTeX' : 'Export Markdown'}
                            >
                              Export
                            </Action>
                            <Action icon={Settings2} onClick={() => show('settings')}>
                              Settings
                            </Action>
                          </div>
                          <div className="menu-bottom">
                            <button
                              className="menu-save"
                              title={note.path}
                              onClick={() => show(demo ? 'demo' : 'vaults')}
                            >
                              {busy ? (
                                <RefreshCw size={13} className="spinning" />
                              ) : book.blocked || isDetached ? (
                                <Cloud size={13} />
                              ) : (
                                <Check size={14} />
                              )}
                              {busy
                                ? 'Saving…'
                                : book.blocked
                                  ? 'Save failed'
                                  : demo
                                    ? 'Sample notebook'
                                    : isDetached
                                      ? 'Cached locally'
                                      : vault.connection
                                        ? sync.label
                                        : vault.kind === 'browser'
                                          ? desktop
                                            ? 'Saved on device'
                                            : 'Saved in browser'
                                          : 'Saved in folder'}
                            </button>
                            <IconButton
                              icon={Trash2}
                              label="Move to trash"
                              onClick={() => {
                                book.trash(note)
                                forgetSelection()
                                setMenu(false)
                                notify('Moved to trash')
                              }}
                            />
                          </div>
                        </Popover>
                      )}
                    </div>
                  </div>
                )}
                {source ? (
                  <Source
                    key={rev}
                    note={note}
                    edit={(text) => book.edit(note.id, text)}
                    spellcheck={prefs.spellcheck}
                  />
                ) : (
                  <Blocks
                    key={rev}
                    text={note.text}
                    notes={notes}
                    source={note}
                    askPair={
                      ai
                        ? undefined
                        : (target) =>
                            bring(Assistant, () => {
                              setWriting(false)
                              setAI({ initial: 'ask', selection: '', pair: target.id })
                              setFocus(false)
                              tuck(1280)
                              setOutline(false)
                            })
                    }
                    onEdit={(text) => book.edit(note.id, text)}
                    onReady={ready}
                    readImage={(path) => book.picture(path, note.path)}
                    storeImage={demo ? undefined : (file) => book.embedImage(note, file)}
                    askAI={askAI}
                    clip={() => keepPassage()}
                    error={(e) => notify(message(e))}
                    follow={follow}
                  />
                )}
              </article>
            ) : (
              <div className="empty-work">
                <h1>{notes.length ? 'No notes here' : 'No notes yet'}</h1>
                <p>
                  {demo
                    ? 'This is a sample notebook. Changes here disappear when you leave.'
                    : isDetached
                      ? `What you write is saved ${device}. Reconnect the folder “${vault.name}” to save it there.`
                      : vault.kind === 'browser'
                        ? `What you write is saved ${device}.`
                        : `What you write is saved as plain files in the folder “${vault.name}”.`}
                </p>
                {!!notes.length && (
                  <p>
                    You can restore {notes.length} {notes.length === 1 ? 'note' : 'notes'} from the
                    trash.
                  </p>
                )}
                <div>
                  <button className="button primary" onClick={() => create('')}>
                    <SquarePen />
                    New note
                  </button>
                  <button className="button quiet" onClick={() => show(demo ? 'demo' : 'vaults')}>
                    <FolderOpen />
                    Your vaults
                  </button>
                </div>
              </div>
            )}
          </div>
          {printing && note && (
            <Guard close={broke(Typeset, () => print(undefined))}>
              <Typeset
                key={note.id}
                note={note}
                close={() => print(undefined)}
                jump={jump}
                notify={notify}
              />
            </Guard>
          )}
          {!ai && outline && note && !focus && !graph && !hasStudy && (
            <Guard close={broke(Outline, () => setOutline(false))}>
              <Outline
                key={note.id}
                note={note}
                notes={notes}
                open={open}
                close={() => setOutline(false)}
                wrapper={paper}
                source={source}
                graph={() =>
                  bring(Graph, () => {
                    setOutline(false)
                    toggleGraph()
                  })
                }
                discover={() =>
                  bring(Discover, () => {
                    setOutline(false)
                    show('discover')
                  })
                }
              />
            </Guard>
          )}
        </div>
      </div>
      {companion && (
        <Guard close={broke(Assistant, () => setAI(null))}>
          <Assistant
            key={
              companion.note.id +
              (companion.ai.pair ?? '') +
              (companion.ai.clippings
                ? 'saved:' + readingId
                : companion.ai.vaultSearch
                  ? 'vault'
                  : '') +
              (companion.ai.initial ?? '')
            }
            {...actions}
            // A remark opens its note with terms to find. The leaf stays beside it.
            open={(id, terms) => open(id, terms, !!terms && width() >= 1000)}
            note={companion.note}
            {...companion.ai}
            leaving={!reading}
            alone={covered && !shelf}
            source={source}
            locate={(quote) => {
              byHand.current = false
              if (width() < 1000) {
                flushSync(() => setAI(null))
                // The sheet takes focus. The editor would raise the keyboard.
                paper.current?.focus({ preventScroll: true })
              }
              if (paper.current) revealQuote(paper.current, quote, true)
            }}
            browseSaved={(value) => {
              resume(value)
              show('passages')
            }}
            clip={() =>
              keepPassage({
                selection: companion.ai.selection,
                highlight: companion.ai.highlight,
                passage: companion.ai.passage,
                selectedSource: companion.ai.selectedSource,
              })
            }
            close={closeAI}
            graph={toggleGraph}
            study={showStudy}
          />
        </Guard>
      )}
      {quote && (
        <Guard close={broke(Clipping, () => setQuote(undefined))}>
          <Clipping
            book={book}
            quote={quote}
            close={() => setQuote(undefined)}
            saved={(id) => {
              setQuote(undefined)
              setAI(null)
              notify('Passage saved', id)
            }}
          />
        </Guard>
      )}
      {toast && (
        <div ref={leaves} className="toast" role="status">
          {toast.text}
          {toast.noteId && notes.some((n) => n.id === toast.noteId && !n.trashed) && (
            <button
              className="show-clipping"
              onClick={() => {
                setToast(undefined)
                open(toast.noteId!)
              }}
            >
              Open
            </button>
          )}
          {toast.long && (
            <button
              // Whoever is writing keeps the caret.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                flushSync(() => setToast(undefined))
                if (document.activeElement === document.body) land(rest())
              }}
            >
              Dismiss
            </button>
          )}
        </div>
      )}
      {panel === 'search' || panel === 'commands' ? (
        <Search
          {...actions}
          firstCommands={panel === 'commands'}
          run={execute}
          state={{
            note,
            notes,
            demo,
            desktop,
            graph,
            study: hasStudy,
            source: !!source,
            outline,
            focus,
            printing: !!printing,
          }}
        />
      ) : panel === 'discover' && note ? (
        <Guard close={broke(Discover, () => show(null))}>
          <Discover
            key={note.id}
            {...actions}
            note={note}
            ask={(pair) => {
              show(null)
              askAI(undefined, { initial: pair ? 'ask' : 'scan', selection: '', pair })
            }}
          />
        </Guard>
      ) : panel === 'passages' ? (
        <Guard close={broke(Passages, () => show(null))}>
          <Passages
            notes={notes}
            active={note?.id}
            restore={resumeReading}
            close={() => show(null)}
            open={open}
            reveal={reveal}
            usePassages={(clippings) => {
              show(null)
              if (!note) open(clippings.reading.found[0].note.id)
              nextReading((i) => i + 1)
              askAI(undefined, { selection: '', clippings })
            }}
          />
        </Guard>
      ) : panel === 'cook' && note ? (
        <Guard close={broke(Cooking, () => show(null))}>
          <Cooking
            key={note.id}
            name={title(note.path)}
            text={note.text}
            cover={note.cover}
            coverY={note.coverY}
            close={() => show(null)}
          />
        </Guard>
      ) : panel === 'calendar' ? (
        <Guard close={broke(Calendar, () => show(null))}>
          <Calendar {...actions} compose={composeDay} />
        </Guard>
      ) : panel === 'share' && note ? (
        <Guard close={broke(ShareDialog, () => show(null))}>
          <ShareDialog
            key={note.id}
            note={note}
            editor={editor.current}
            close={() => show(null)}
            flush={() => book.flush()}
          />
        </Guard>
      ) : panel === 'newNote' || panel === 'templates' || panel === 'saveTemplate' ? (
        <NewNote
          key={panel}
          {...actions}
          destination={destination}
          dailyDate={panel === 'newNote' ? dailyDate : undefined}
          proposed={panel === 'newNote' ? proposed : ''}
          preset={panel === 'newNote' ? starter : undefined}
          created={created}
          source={note}
          manage={panel === 'templates'}
          saveTemplate={panel === 'saveTemplate'}
        />
      ) : panel === 'sync' || panel === 'openCloud' || panel === 'openServer' ? (
        <SyncDialog
          {...actions}
          sync={sync}
          start={panel === 'openCloud' ? 'cloud' : 'self'}
          separate={panel !== 'sync'}
        />
      ) : (
        <Panels
          key={panel ?? 'none'}
          {...actions}
          panel={panel}
          prefs={prefs}
          note={note}
          update={update}
          switchSource={switchSource}
        />
      )}
      {demo && (
        <a href="/app" className="demo-open" aria-label="Open full app">
          <ArrowUpRight size={15} />
        </a>
      )}
    </div>
  )
}
