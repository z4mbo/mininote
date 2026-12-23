import { dailyPreferences, sameDaily } from './days'
import { legacyReviews, mergeReviews, sameReviews } from '../study/reviews'
import { schedule, type Grade, type RecordBook } from '../study/decks'
import type { exchange } from '../sync/client'
import { renamedReferences } from './links'
import { checkWebp, checksum } from './bytes'
import { encodeImage } from './covers'
import {
  assetKey,
  imageMime,
  imagePath,
  linkedImages,
  managedPath,
  managedHash,
  moveImages,
  imageLink,
  copyImages,
} from './assets'
import { storage, type Shelf } from './db'
import { delta, rebase } from './replica'
import { canPick, chooseFolder, desktop, openDisk } from './disk'
import { independentFolder, emptyDestination } from './destinations'
import { dirty, makeNote, type Disk, type Note, type Snapshot, type Vault } from './model'
import {
  assertText,
  basename,
  isTex,
  MAX_FILES,
  MAX_NOTE_BYTES,
  MAX_VAULT_BYTES,
  availablePath,
  cleanTitle,
  dirname,
  extension,
  join,
  keyForPath,
  title,
  validatePath,
} from './paths'
import { reconcile } from './reconcile'
import { starterNotes } from './starter'

export function message(e: unknown) {
  if (e instanceof Error && e.name === 'QuotaExceededError')
    return 'Storage is full. Export a backup or free up space on this device and retry.'
  return e instanceof Error ? e.message : String(e)
}

// The database refused a write. It is already on the page when it is thrown.
class SaveError extends Error {}
type Problem = 'save' | 'history' | 'study' | 'other'

const sizes = new WeakMap<Note, number>()
const encoder = new TextEncoder()
function encodedSize(note: Note) {
  const cached = sizes.get(note)
  if (cached !== undefined) return cached
  const size = encoder.encode(note.text).length
  sizes.set(note, size)
  return size
}
function checkCapacity(notes: Note[]) {
  let count = 0,
    size = 0
  for (const n of notes) {
    if (n.trashed) continue
    if (++count > MAX_FILES || (size += encodedSize(n)) > MAX_VAULT_BYTES)
      throw Error(
        'A vault holds 4,000 notes and 64 MB of text. Move some notes to a new vault first.',
      )
  }
}

export class Notebook {
  demo = false
  private listeners = new Set<() => void>()
  private snapshot!: Snapshot
  private disk?: Disk
  private images: string[] = []
  picture = async (value: string, source: string) => {
    const resolved = imagePath(this.images, value, source)
    if (resolved) return this.readImage(resolved)
  }
  private readImage(path: string) {
    return this.disk?.image
      ? this.disk.image(path)
      : storage.image(assetKey(this.snapshot.vault.id, path), imageMime(path))
  }
  private async storeImage(bytes: ArrayBuffer, expected: string) {
    checkWebp(bytes)
    const { vault, isDetached } = this.snapshot
    if (this.demo || isDetached) throw Error('Connect a local vault to add images.')
    const path = managedPath(expected)
    if ((await checksum(bytes)) !== expected)
      throw Error('This image changed while it was being saved.')
    if (this.snapshot.vault.id !== vault.id) throw Error('The active vault changed.')
    if (this.disk) {
      if (!this.disk.writeImage || (await this.disk.writeImage(bytes)) !== path)
        throw Error('Could not save this image to the vault folder.')
    } else {
      await storage.set(assetKey(vault.id, path), bytes)
    }
    if (this.snapshot.vault.id !== vault.id) throw Error('The active vault changed.')
    if (!this.images.includes(path)) this.images = [...this.images, path]
    const assets = this.snapshot.vault.assets ?? []
    if (!assets.includes(path)) {
      this.updateVault({ assets: [...assets, path] })
      await this.drain()
    }
    return path
  }
  async embedImage(note: Note, file: File) {
    const original = this.snapshot.vault.id
    const bytes = await (await encodeImage(file)).arrayBuffer()
    const hash = await checksum(bytes)
    if (original !== this.snapshot.vault.id || this.snapshot.active !== note.id)
      throw Error('Choose the image again in the current note.')
    const path = await this.storeImage(bytes, hash)
    const current = this.snapshot.notes.find((n) => n.id === note.id && !n.trashed)
    if (!current || this.snapshot.active !== note.id) throw Error('The active note changed.')
    return imageLink(current.path, path)
  }
  syncImages() {
    const vault = this.snapshot.vault.id
    const known = new Set(this.images.map(managedHash).filter((i): i is string => !!i))
    const verify = () => {
      if (vault !== this.snapshot.vault.id) throw Error('The active vault changed.')
    }
    return {
      known,
      read: async (hash: string) => {
        verify()
        if (!known.has(hash)) return
        return (await this.readImage(managedPath(hash)))?.arrayBuffer()
      },
      save: async (hash: string, data: ArrayBuffer) => {
        verify()
        await this.storeImage(data, hash)
        known.add(hash)
      },
    }
  }
  externalImages() {
    return linkedImages(this.images, this.snapshot.notes).filter((path) => !managedHash(path))
  }
  async makePortable(paths: string[], progress: (text: string) => void) {
    const { notes, vault } = this.snapshot
    const eligible = new Set(this.externalImages())
    const copy = new Map<string, string>()
    function check(current: Snapshot) {
      if (current.vault.id !== vault.id || current.notes !== notes)
        throw Error('The vault changed. Review the files and try again.')
    }
    const selected = [...new Set(paths)]
    if (!selected.length || selected.some((path) => !eligible.has(path)))
      throw Error('Choose a linked local picture.')
    if (selected.length > 256) throw Error('Choose up to 256 images at a time.')
    for (const path of selected) {
      check(this.snapshot)
      progress('Copying image ' + (copy.size + 1) + ' of ' + selected.length + '…')
      const image = await this.readImage(path)
      if (!image) throw Error('Could not read ' + path)
      const blob = await encodeImage(new File([image], basename(path), { type: image.type }))
      const bytes = await blob.arrayBuffer()
      const hash = await checksum(bytes)
      check(this.snapshot)
      copy.set(path, await this.storeImage(bytes, hash))
    }
    check(this.snapshot)
    const previous: Note[] = [],
      changed: Note[] = []
    const next = notes.map((n) => {
      if (n.trashed || isTex(n.path)) return n
      const text = copyImages(n.text, this.images, n.path, copy)
      if (text === n.text) return n
      assertText(text)
      previous.push(n)
      const result = { ...n, text, modified: Date.now() }
      changed.push(result)
      return result
    })
    checkCapacity(next)
    progress('Saving previous versions…')
    for (let i = 0; i < previous.length; i += 8)
      await Promise.all(previous.slice(i, i + 8).map((n) => storage.checkpoint(n, true)))
    check(this.snapshot)
    const { active, rev } = this.snapshot
    this.replace(next, changed, active, rev + Number(changed.some((n) => n.id === active)))
    await this.flush()
    if (this.blocked) throw Error(this.snapshot.error)
    return changed.length
  }
  attachments() {
    const paths = linkedImages(this.images, this.snapshot.notes)
    const id = this.snapshot.vault.id
    return paths.map((path) => ({
      path,
      read: () => {
        if (this.snapshot.vault.id !== id) throw Error('The active vault changed during backup.')
        return this.readImage(path)
      },
    }))
  }
  private pending = new Set<Promise<void>>()
  private timer?: ReturnType<typeof setTimeout>
  private writing?: Promise<void>
  private checkpointAt = new Map<string, number>()
  private moving = false
  private refreshing?: Promise<void>
  private shelf!: Shelf
  private sequence = Promise.resolve()
  private channel?: BroadcastChannel

  watchTabs() {
    if (this.demo) return
    if (typeof BroadcastChannel !== 'undefined') {
      const channel = new BroadcastChannel('mininote:revisions')
      this.channel = channel
      channel.onmessage = ({ data }) => {
        if (data?.id === this.snapshot.vault.id && data.generation > this.shelf.generation)
          this.track(this.catchUp())
      }
    }
    const resume = () => {
      if (!document.hidden) this.track(this.catchUp())
    }
    window.addEventListener('focus', resume)
    window.addEventListener('pageshow', resume)
    document.addEventListener('visibilitychange', resume)
    resume()
    return () => {
      this.channel?.close()
      this.channel = undefined
      window.removeEventListener('focus', resume)
      window.removeEventListener('pageshow', resume)
      document.removeEventListener('visibilitychange', resume)
    }
  }
  savedModified(id: string) {
    return this.shelf?.notes.find((n) => n.id === id)?.modified
  }
  // What the database may hold of a note: the version it last confirmed, and
  // the one of a commit it has not answered yet.
  savedVersions(id: string) {
    const versions = [this.shelf?.notes, this.flight].map((l) => l?.find((n) => n.id === id))
    return versions[1] ? versions : versions.slice(0, 1)
  }
  private flight?: Note[]
  catchUp = () => this.persist(true)
  private persist(refresh = false): Promise<void> {
    if (this.demo) return Promise.resolve()
    const id = this.snapshot.vault.id
    const job = async () => {
      if (id !== this.snapshot.vault.id) return
      for (;;) {
        if (refresh) {
          const latest = await storage.shelf(id, this.shelf.generation)
          if (this.snapshot.vault.id !== id) return
          if (latest) {
            const merged = rebase(this.shelf, this.snapshot, latest)
            this.shelf = merged.accepted
            const paths = merged.update.vault.assets ?? []
            this.images = this.disk ? [...new Set([...this.images, ...paths])] : paths
            this.notify(merged.update)
          }
        }
        const current = this.snapshot
        const update =
          current.notes !== this.shelf.notes || current.vault !== this.shelf.vault
            ? delta(this.shelf, current)
            : null
        if (!update) {
          this.shelf.notes = current.notes
          // The database has just answered, and nothing is left to write.
          if (refresh) this.settled('save')
          return
        }
        const head = this.shelf.generation
        this.flight = current.notes
        const landed = await storage
          .commit(head, current.vault, update.changed, update.deleted)
          .finally(() => (this.flight = undefined))
        if (landed) {
          if (this.snapshot.vault.id !== id) return
          this.shelf = { vault: current.vault, notes: current.notes, generation: head + 1 }
          this.channel?.postMessage({ id, generation: head + 1 })
          this.settled('save')
          return
        }
        refresh = true
      }
    }
    const next = this.sequence.then(job).catch((e) => {
      if (id === this.snapshot.vault.id) this.problem('save', message(e))
      throw new SaveError(message(e), { cause: e })
    })
    this.sequence = next.catch(() => {})
    return next
  }
  private async exclusive(action: () => Promise<void>) {
    const id = this.snapshot.vault.id
    const run = async () => {
      if (id !== this.snapshot.vault.id) return
      await this.catchUp()
      if (id === this.snapshot.vault.id) await action()
    }
    if (typeof navigator !== 'undefined' && navigator.locks)
      await navigator.locks.request('mininote:disk:' + id, run)
    else await run()
  }

  subscribe = (cb: () => void) => {
    this.listeners.add(cb)
    return () => {
      this.listeners.delete(cb)
    }
  }
  state = () => this.snapshot
  private notify(change: Partial<Snapshot>) {
    this.snapshot = { ...this.snapshot, ...change }
    for (const cb of this.listeners) cb()
  }
  warn = (warning?: string) => this.notify({ warning })
  // Each kind of trouble ends on its own, so that a save that went through
  // never hides a folder that didn't.
  private problems = new Map<Problem, string>()
  private showProblems() {
    this.notify({ error: [...new Set(this.problems.values())].join(' ') || undefined })
  }
  private problem(kind: Problem, text: string) {
    this.problems.set(kind, text)
    this.showProblems()
  }
  private settled(...kinds: Problem[]) {
    if (kinds.filter((kind) => this.problems.delete(kind)).length) this.showProblems()
  }
  // Old study progress stays in its own record until it has moved, so it is
  // no reason to keep somebody in this vault or on this page.
  get blocked() {
    return [...this.problems.keys()].some((kind) => kind !== 'study')
  }
  fail = (e: unknown) => {
    if (!(e instanceof SaveError)) this.problem('other', message(e))
  }
  private track(job: Promise<void>) {
    this.pending.add(job)
    void job.catch(this.fail).finally(() => {
      this.pending.delete(job)
      if (!this.pending.size && !this.writing && !this.timer) this.notify({ busy: false })
    })
  }
  // The versions of each note that the history has not taken yet, oldest first.
  // Only their own success ends them. Nobody leaves a vault while some remain,
  // so they always belong to the open one.
  private versions = new Map<
    string,
    { list: { note: Note; force: boolean }[]; running: boolean; failed: boolean }
  >()
  private checkpoint(note: Note, force: boolean) {
    const waiting = this.versions.get(note.id) ?? { list: [], running: false, failed: false }
    this.versions.set(note.id, waiting)
    const { list, failed } = waiting
    // What was due while the history refused stays due, however late it goes.
    force ||= failed
    // shortcut: 20 versions wait for a note, as many as its history keeps, and
    // later ones are not kept. Raise it if a history can fail for that long.
    if (list.length < 20 && !list.some((v) => v.note.text === note.text && (v.force || !force)))
      list.push({ note, force })
    this.record(note.id)
  }
  private record(id: string) {
    const waiting = this.versions.get(id)
    if (!waiting || waiting.running) return
    const { list } = waiting
    waiting.running = true
    const run = async () => {
      try {
        while (list.length) {
          await storage.checkpoint(list[0].note, list[0].force)
          list.shift()
        }
        this.versions.delete(id)
        if (!this.versions.size) this.settled('history')
      } catch (e) {
        waiting.failed = true
        for (const version of list) version.force = true
        this.problem('history', message(e))
      } finally {
        waiting.running = false
      }
    }
    this.track(run())
  }
  private retryHistory() {
    const ids = new Set(this.snapshot.notes.map((n) => n.id))
    for (const id of this.versions.keys()) {
      // A note deleted for good takes its versions with it.
      if (!ids.has(id)) this.versions.delete(id)
      else this.record(id)
    }
    if (!this.versions.size) this.settled('history')
  }
  private async drain() {
    while (this.pending.size) await Promise.all([...this.pending])
  }
  private async init(blank: boolean) {
    const vaults = await storage.vaults()
    // Only a preference, as when it is written.
    const previous = await storage.get<string>('lastVault').catch(() => undefined)
    let vault = vaults.find((v) => v.id === previous) ?? vaults[0]
    const first = !vault
    if (first) {
      const defaultDesktop = desktop ? await chooseFolder(true) : null
      vault = defaultDesktop ?? {
        id: crypto.randomUUID(),
        kind: 'browser',
        name: 'Personal',
        folders: [],
      }
      const notes = defaultDesktop || blank ? [] : starterNotes()
      vault.selected = notes[0]?.id
      vault = await storage.initialize(vault, notes, true)
      vaults.push(vault)
    }
    await this.activate(vault, vaults, false)
    if (desktop && first && this.disk && !this.snapshot.notes.length && !this.snapshot.error) {
      this.addNotes(starterNotes())
    }
    return this
  }
  // A visit that came to write starts without the examples.
  static open(blank = false) {
    return new Notebook().init(blank)
  }
  static preview() {
    const book = new Notebook()
    const notes = starterNotes()
    const vault: Vault = {
      id: 'preview',
      kind: 'browser',
      name: 'Personal',
      folders: [],
      selected: notes[0].id,
    }
    book.demo = true
    book.snapshot = { vault, vaults: [vault], active: notes[0].id, notes, busy: false, rev: 0 }
    return book
  }

  private async activate(vault: Vault, vaults: Vault[], prompt: boolean, disk?: Disk) {
    // Permission prompts must be directly associated with a user gesture.
    let warning: string | undefined
    try {
      disk ??= await openDisk(vault, prompt)
    } catch (e) {
      warning = message(e)
    }
    let shelf = await storage.shelf(vault.id)
    // The vault being left may have been edited or read again since, and that
    // may have failed already. leave() throws while any of it is unsaved.
    while (this.working || this.blocked) {
      await this.leave()
      shelf = await storage.shelf(vault.id)
    }
    if (!shelf) throw new Error('Unable to open the vault.')
    // From here to notify nothing may wait. A shelf beside another vault's
    // snapshot reads as if every note there had been deleted.
    this.shelf = shelf
    const { notes } = shelf
    vault = shelf.vault
    vaults = vaults.map((v) => (v.id === vault.id ? vault : v))
    const active =
      notes.find((n) => n.id === vault.selected && !n.trashed) ?? notes.find((n) => !n.trashed)
    this.disk = disk
    this.images = vault.assets ?? []
    this.problems.clear()
    this.notify({
      vault,
      vaults,
      active: active?.id ?? null,
      notes,
      busy: false,
      error: undefined,
      warning,
      isDetached: vault.kind !== 'browser' && !this.disk,
      rev: (this.snapshot?.rev ?? 0) + 1,
    })
    await this.moveReviews()
    // Only the vault that opens next time depends on this.
    await storage.set('lastVault', vault.id).catch(() => {})
    if (this.disk) await this.refresh()
  }
  // Review schedules used to live beside the notes. Their record goes only
  // after the notes that took them over are saved.
  private async moveReviews() {
    const { id } = this.snapshot.vault
    try {
      const legacy = await storage.get<RecordBook>('study:' + id)
      if (this.snapshot.vault.id !== id) return
      if (legacy) {
        const notes = this.snapshot.notes.map((n) => {
          // A card may have been graded while the record could not be read.
          const old = legacyReviews({ ...n, reviews: undefined }, legacy).reviews
          const reviews = mergeReviews(n.reviews, old)
          return sameReviews(n.reviews, reviews) ? n : { ...n, reviews }
        })
        this.notify({ notes })
        await this.persist()
        if (this.snapshot.vault.id !== id) return
        await storage.remove('study:' + id)
      }
      this.settled('study')
    } catch {
      if (this.snapshot.vault.id === id)
        this.problem(
          'study',
          'Your earlier study progress hasn’t moved into your notes yet. It is still safe on this device. Please try again.',
        )
    }
  }

  async restoreVault(file: File) {
    const { restoreArchive } = await import('./backup')
    const { vault, notes, extras } = await restoreArchive(file)
    await this.leave()
    await storage.initialize(vault, notes, false, extras)
    await this.activate(vault, await storage.vaults(), false)
    return notes.length
  }
  private async switchTo(vault: Vault, disk?: Disk) {
    await this.leave()
    await storage.initialize(vault, [])
    await this.activate(vault, await storage.vaults(), true, disk)
  }
  async switchVault(id: string) {
    const vault = this.snapshot.vaults.find((v) => v.id === id)
    if (!vault) throw new Error('This vault no longer exists.')
    const disk = await openDisk(vault, true)
    await this.switchTo(vault, disk)
  }
  async createVault(name: string) {
    if (!name.trim()) throw new Error('Give this vault a name.')
    await this.switchTo({
      name: name.trim(),
      kind: 'browser',
      id: crypto.randomUUID(),
      folders: [],
    })
  }
  private async downloadDisk(folder: Vault) {
    await independentFolder(folder, await storage.vaults())
    const disk = await openDisk(folder)
    if (!disk) throw Error('Allow read and write access to connect this folder.')
    await emptyDestination(disk)
    return disk
  }
  async chooseDownloadFolder() {
    const folder = await chooseFolder()
    if (!folder) return
    await this.downloadDisk(folder)
    return folder
  }
  async startDownloadFolder(folder: Vault) {
    const from = this.snapshot.vault.id
    const run = async () => {
      await this.leave()
      const disk = await this.downloadDisk(folder)
      if (this.snapshot.vault.id !== from)
        throw Error('The active vault changed. Try connecting again.')
      if ((await storage.initialize(folder, [])) !== folder)
        throw Error('That folder is already open. Choose a different one.')
      await this.activate(folder, await storage.vaults(), false, disk)
      if (
        this.snapshot.vault.id !== folder.id ||
        this.snapshot.error ||
        this.snapshot.notes.length ||
        this.images.length
      )
        throw Error('The folder changed while opening. Sync is still off.')
    }
    if (typeof navigator !== 'undefined' && navigator.locks)
      await navigator.locks.request('mininote:folders', run)
    else await run()
  }
  async pick() {
    if (!canPick) throw new Error('Folder access requires the desktop app, Chrome or Edge.')
    const chosen = await chooseFolder()
    if (!chosen) return false
    for (const v of this.snapshot.vaults) {
      if (
        v.id === chosen.id ||
        (v.handle && chosen.handle && (await v.handle.isSameEntry(chosen.handle)))
      ) {
        await this.switchVault(v.id)
        return true
      }
    }
    const disk = await openDisk(chosen, true)
    if (!disk) throw new Error('Access to the folder was denied.')
    await this.switchTo(chosen, disk)
    return true
  }
  async reconnect() {
    const disk = await openDisk(this.snapshot.vault, true)
    if (!disk) throw new Error('Allow read and write access to reconnect this vault.')
    this.disk = disk
    this.notify({ isDetached: false })
    await this.refresh()
  }
  private updateVault(change: Partial<Vault>) {
    const vault = { ...this.snapshot.vault, ...change }
    this.notify({ vault, vaults: this.snapshot.vaults.map((v) => (v.id === vault.id ? vault : v)) })
    if (!this.demo) this.track(this.persist())
  }
  refresh(): Promise<void> {
    if (this.refreshing) return this.refreshing
    if (!this.disk) return Promise.resolve()
    this.refreshing = this.readFolder().finally(() => {
      this.refreshing = undefined
    })
    return this.refreshing
  }
  // The page keeps a title that is still being typed. It hands it over here,
  // before its note is saved or left, and says whether the name could be used.
  settle?: () => boolean
  async save() {
    const settled = this.settle?.() ?? true
    await this.flush()
    return settled && !this.blocked
  }
  unsaved = () => (this.shelf && delta(this.shelf, this.snapshot)?.changed) ?? []
  private get working() {
    return !!(this.refreshing || this.timer || this.pending.size || this.writing)
  }
  // A folder may be read when somebody closes the window or changes vaults,
  // and flush() stands back meanwhile. Wait for that pass and any edits made
  // while it was running.
  private async finish() {
    do {
      await this.refreshing
      await this.flush()
      if (this.blocked) return false
    } while (this.working)
    return true
  }
  private async leave() {
    if (!(await this.finish())) throw Error('Resolve the save error before switching vaults.')
  }
  async prepareClose() {
    this.settle?.()
    return this.finish()
  }
  private async readFolder() {
    if (!this.disk) return
    this.moving = true
    const vaultId = this.snapshot.vault.id
    try {
      clearTimeout(this.timer)
      this.timer = undefined
      await this.writing
      this.retryHistory()
      await this.drain()
      await this.exclusive(async () => {
        if (!this.disk) return
        const { files, skipped, images = [] } = await this.disk.scan()
        if (vaultId !== this.snapshot.vault.id) return
        this.images = images
        const { notes, conflicts } = reconcile(this.snapshot.notes, files, skipped)
        const changes = notes.filter(
          (n, i) =>
            n !== this.snapshot.notes[i] &&
            (n.path !== this.snapshot.notes[i]?.path ||
              n.text !== this.snapshot.notes[i]?.text ||
              n.trashed !== this.snapshot.notes[i]?.trashed ||
              n.disk?.text !== this.snapshot.notes[i]?.disk?.text ||
              n.disk?.path !== this.snapshot.notes[i]?.disk?.path),
        )
        for (const n of changes) {
          const previous = this.snapshot.notes.find((p) => p.id === n.id)
          if (previous && previous.text !== n.text) this.checkpoint(previous, true)
        }
        const active =
          notes.find((n) => n.id === this.snapshot.active && !n.trashed) ??
          notes.find((n) => !n.trashed)
        const changedActive = changes.some((n) => n.id === active?.id)
        const warnings = [
          conflicts
            ? 'A file changed elsewhere. Your edits are safe in a separate local copy.'
            : '',
          skipped ? skipped + ' unsupported or oversized entries were left untouched.' : '',
        ].filter(Boolean)
        this.notify({
          notes,
          active: active?.id ?? null,
          rev: this.snapshot.rev + (changedActive ? 1 : 0),
          warning: warnings.join(' ') || this.snapshot.warning,
        })
        this.settled('other')
        await this.persist()
      })
      if (this.problems.has('study')) await this.moveReviews()
    } catch (e) {
      this.fail(e)
    } finally {
      this.moving = false
    }
    if (!this.blocked) await this.flush()
  }
  private replace(
    notes: Note[],
    changed: Note[],
    active = this.snapshot.active,
    rev = this.snapshot.rev,
  ) {
    this.notify({ notes, active, rev, busy: !this.demo })
    if (this.demo) return
    if (changed.length) this.track(this.persist())
    else this.notify({ busy: false })
    if (this.disk) {
      clearTimeout(this.timer)
      this.timer = setTimeout(() => void this.flush(), 350)
    }
  }
  private async writeOut() {
    if (!this.disk) return
    let acknowledged = 0
    while (this.disk) {
      const n = this.snapshot.notes.find(dirty)
      if (!n) break
      const old = n.disk
      if (!n.trashed) {
        await this.disk.write(n.path, n.text, old?.path === n.path ? old.text : null)
      }
      if (old && (n.trashed || old.path !== n.path)) {
        await this.disk.trash(old.path, old.text)
      }
      const live = this.snapshot.notes.find((item) => item.id === n.id)
      if (!live) continue
      const saved = { ...live, disk: n.trashed ? undefined : { path: n.path, text: n.text } }
      this.notify({ notes: this.snapshot.notes.map((item) => (item === live ? saved : item)) })
      await this.persist()
      acknowledged++
    }
    if (acknowledged) this.settled('other')
  }
  async retrySave() {
    if (!this.snapshot.error || this.demo) return
    if (this.disk) return this.refresh()
    this.notify({ busy: true })
    try {
      await this.drain()
      await this.catchUp()
      this.retryHistory()
      await this.drain()
      this.settled('other')
      if (this.problems.has('study')) await this.moveReviews()
    } catch (error) {
      this.fail(error)
    } finally {
      if (!this.pending.size) this.notify({ busy: false })
    }
  }
  async flush() {
    clearTimeout(this.timer)
    this.timer = undefined
    if (this.moving) return
    try {
      await this.drain()
      if (this.writing) await this.writing
      if (this.disk && !this.writing && this.snapshot.notes.some(dirty)) {
        this.notify({ busy: true })
        this.writing = this.exclusive(() => this.writeOut()).finally(() => {
          this.writing = undefined
        })
        await this.writing
      }
    } catch (e) {
      this.fail(e)
    } finally {
      if (!this.pending.size && !this.timer && !this.writing) this.notify({ busy: false })
    }
  }
  select = (id: string | null) => {
    if (id === this.snapshot.active) return
    if (id && !this.snapshot.notes.some((n) => n.id === id && !n.trashed)) return
    this.settle?.()
    this.notify({ active: id })
    this.updateVault({ selected: id ?? undefined })
  }
  private change(id: string, patch: Partial<Note>, reset = false) {
    const note = this.snapshot.notes.find((n) => n.id === id)
    if (!note) return
    const next = { ...note, ...patch }
    const notes = this.snapshot.notes.map((n) => (n === note ? next : n))
    const active =
      next.trashed && this.snapshot.active === id
        ? (notes.find((n) => !n.trashed)?.id ?? null)
        : this.snapshot.active
    this.replace(notes, [next], active, this.snapshot.rev + (reset ? 1 : 0))
    if (active !== this.snapshot.vault.selected) this.updateVault({ selected: active ?? undefined })
  }
  private paths(except?: string) {
    return this.snapshot.notes.filter((n) => !n.trashed && n.id !== except).map((n) => n.path)
  }
  addNotes(notes: Note[], options: { open?: boolean } = {}) {
    if (!notes.length) return
    checkCapacity([...notes, ...this.snapshot.notes])
    const paths = this.paths()
    const added = notes.map((n) => {
      assertText(n.text)
      const path = availablePath(dirname(n.path), title(n.path), paths, extension(n.path))
      paths.push(path)
      return { ...n, path }
    })
    this.replace([...added, ...this.snapshot.notes], added)
    if (options.open !== false) this.select(added[0].id)
  }
  create = (folder = '', name = 'Untitled', text = '') => {
    const n = makeNote(availablePath(folder, cleanTitle(name), this.paths()), text)
    this.addNotes([n])
    return n.id
  }
  duplicate = (n: Note) =>
    this.create(dirname(n.path), title(n.path) + ' copy' + extension(n.path), n.text)
  edit = (id: string, text: string, reset = false) => {
    const note = this.snapshot.notes.find((n) => n.id === id)
    if (!note || note.text === text) return
    try {
      assertText(text)
      if (this.snapshot.notes.length * MAX_NOTE_BYTES > MAX_VAULT_BYTES) {
        checkCapacity(this.snapshot.notes.map((n) => (n === note ? { ...n, text } : n)))
      }
    } catch (e) {
      // Reset the editor to the last accepted version instead of displaying
      // data that the next save, sync or export cannot contain.
      this.notify({ rev: this.snapshot.rev + 1, warning: 'Edit rejected. ' + message(e) })
      return
    }
    const now = Date.now()
    if (!this.demo && (reset || now - (this.checkpointAt.get(id) ?? 0) > 300000)) {
      this.checkpointAt.set(id, now)
      this.checkpoint(note, reset)
    } else this.record(id)
    this.change(id, { text, modified: now }, reset)
  }
  rename = (n: Note, name: string, folder = dirname(n.path)) => {
    const clean = name
      .trim()
      .replace(/\.(md|tex)$/i, '')
      .trim()
    if (!clean) throw new Error('A note needs a title.')
    if (clean.includes('/')) throw new Error('Titles can’t contain a slash.')
    const path = validatePath(join(folder, clean + extension(n.path)))
    if (n.path === path) return
    if (this.disk && keyForPath(path) === keyForPath(n.path))
      throw new Error('Rename to an intermediate filename before changing case.')
    if (this.paths(n.id).some((p) => keyForPath(p) === keyForPath(path)))
      throw new Error('A note with that name already exists here.')
    const { notes, vault, active, rev } = this.snapshot
    const renamedTemplate = () => {
      if (vault.daily?.template === n.path && /^templates\/.+\.md$/i.test(path))
        this.setDaily({ ...vault.daily, template: path })
    }
    const keepLinks = vault.updateLinks ?? vault.kind === 'browser'
    const updates = keepLinks ? renamedReferences(notes, n, path) : new Map<string, string>()
    if (keepLinks && this.images.length) {
      const adjusted = moveImages(updates.get(n.id) ?? n.text, this.images, n.path, path)
      if (adjusted !== n.text) updates.set(n.id, adjusted)
    }
    if (!updates.size) {
      this.change(n.id, { path, modified: Date.now() })
      renamedTemplate()
      return
    }
    const now = Date.now()
    const changed: Note[] = []
    for (const text of updates.values()) assertText(text)
    const next = notes.map((item) => {
      if (item.id !== n.id && !updates.has(item.id)) return item
      if (!this.demo) this.checkpoint(item, true)
      const updated = {
        ...item,
        path: item.id === n.id ? path : item.path,
        text: updates.get(item.id) ?? item.text,
        modified: now,
      }
      changed.push(updated)
      return updated
    })
    checkCapacity(next)
    this.replace(next, changed, active, rev + Number(!!active && updates.has(active)))
    renamedTemplate()
  }
  setLinkUpdates(updateLinks: boolean) {
    this.updateVault({ updateLinks })
  }
  async addFolder(name: string) {
    const path = validatePath(name.trim(), true)
    if (this.disk) await this.disk.mkdir(path)
    this.updateVault({ folders: [...new Set([...this.snapshot.vault.folders, path])] })
  }
  setDaily(daily: NonNullable<Vault['daily']>) {
    this.updateVault({ daily: dailyPreferences(daily) })
  }
  setDefaultFolder(folder: string) {
    if (folder) validatePath(folder, true)
    this.updateVault({ defaultFolder: folder })
  }
  applyDraft(source: Note, text: string, added: Note[] = []) {
    const original = this.snapshot.notes.find((n) => n.id === source.id && !n.trashed)
    if (!original || original.text !== source.text || original.path !== source.path)
      throw new Error('This note changed. Review the latest version and try again.')
    const paths = new Set(this.paths().map(keyForPath))
    for (const n of added) {
      assertText(n.text)
      const key = keyForPath(validatePath(n.path))
      if (paths.has(key)) throw new Error('Another note already has this name.')
      paths.add(key)
    }
    assertText(text)
    const updated = { ...original, text, modified: Date.now() }
    const next = [...added, ...this.snapshot.notes.map((n) => (n === original ? updated : n))]
    checkCapacity(next)
    if (!this.demo) this.checkpoint(original, true)
    this.replace(next, [updated, ...added], this.snapshot.active, this.snapshot.rev + 1)
  }
  async configureSync(connection?: Vault['connection']) {
    const previous = this.snapshot.vault.connection
    this.updateVault({ connection })
    await this.drain()
    if (previous && previous.id !== connection?.id) {
      await storage.remove('key:' + previous.id)
      await storage.remove('base:' + previous.id)
    }
  }
  availableForSync() {
    return !this.moving && !this.snapshot.isDetached && !this.snapshot.error && !this.writing
  }
  applySync(result: Awaited<ReturnType<typeof exchange>>) {
    if (!result.update) return
    const metadata = result.accepted.data
    const prior = this.snapshot.vault
    if (
      !sameDaily(metadata.daily, prior.daily) ||
      metadata.defaultFolder !== prior.defaultFolder ||
      JSON.stringify(metadata.folders ?? []) !== JSON.stringify(prior.folders)
    )
      this.updateVault({
        folders: metadata.folders ?? [],
        defaultFolder: metadata.defaultFolder,
        daily: metadata.daily,
      })
    const { texts, accepted, conflicts } = result
    const { notes, rev, active } = this.snapshot
    const existing = new Map(notes.filter((n) => !n.trashed).map((n) => [keyForPath(n.path), n]))
    const next = notes.filter((n) => n.trashed)
    const changes: Note[] = []
    const previous = notes.find((n) => n.id === active)
    const conflict = previous && conflicts.get(keyForPath(previous.path))
    for (const f of accepted.data.files) {
      const key = keyForPath(f.path)
      const n = existing.get(key)
      const reviews = result.reviews.get(f.path)
      existing.delete(key)
      const text = texts.get(f.hash)
      if (text === undefined) throw new Error('Some files have not finished downloading.')
      if (
        n &&
        n.text === text &&
        n.path === f.path &&
        !!n.favorite === !!f.favorite &&
        sameReviews(n.reviews, reviews) &&
        n.cover === f.cover &&
        n.coverY === f.coverY
      ) {
        next.push(n)
        continue
      }
      const updated = {
        ...(n ?? makeNote(f.path)),
        text,
        path: f.path,
        modified: f.modified,
        favorite: f.favorite,
        reviews,
        cover: f.cover,
        coverY: f.coverY,
      }
      if (n && n.text !== text) this.checkpoint(n, true)
      next.push(updated)
      changes.push(updated)
    }
    for (const n of existing.values()) {
      const deleted = { ...n, trashed: Date.now() }
      changes.push(deleted)
      next.push(deleted)
    }
    const selected =
      next.find((n) => !n.trashed && (conflict ? n.path === conflict : n.id === active)) ??
      next.find((n) => !n.trashed)
    this.replace(
      next,
      changes,
      selected?.id ?? null,
      rev + Number(selected?.text !== previous?.text),
    )
    if (selected?.id !== active) this.updateVault({ selected: selected?.id })
    if (conflicts.size)
      this.warn(
        'Conflicting edits were kept in separate notes. Search for “conflict” to compare them.',
      )
  }
  review(id: string, key: string, grade: Grade) {
    const note = this.snapshot.notes.find((n) => n.id === id && !n.trashed)
    if (!note) return
    this.change(id, { reviews: { ...note.reviews, [key]: schedule(note.reviews?.[key], grade) } })
  }
  addReviews(id: string, reviews: Note['reviews']) {
    const note = this.snapshot.notes.find((n) => n.id === id)
    const merged = mergeReviews(note?.reviews, reviews)
    if (note && !sameReviews(note.reviews, merged)) this.change(id, { reviews: merged })
  }
  favorite = (n: Note) => this.change(n.id, { favorite: !n.favorite, modified: Date.now() })
  cover = (n: Note, cover: Note['cover'], coverY?: number) =>
    this.change(n.id, { cover, coverY, modified: Date.now() })
  trash = (n: Note) => {
    this.settle?.()
    this.change(n.id, { trashed: Date.now() })
  }
  restore = (n: Note, open = true) => {
    const path = availablePath(dirname(n.path), title(n.path), this.paths(n.id), extension(n.path))
    checkCapacity([...this.snapshot.notes, { ...n, trashed: undefined }])
    this.change(n.id, { path, trashed: undefined })
    if (open) this.select(n.id)
  }
  async purge(n: Note) {
    await this.flush()
    const current = this.snapshot.notes.find((item) => item.id === n.id)
    if (!current?.trashed || current.disk)
      throw new Error('Finish moving the file to the trash first.')
    this.notify({ notes: this.snapshot.notes.filter((item) => item.id !== n.id) })
    this.retryHistory()
    if (!this.demo) await this.persist()
  }
}
