import { describe, expect, it, vi } from 'vitest'
import { makeArchive, restoreArchive } from '../src/core/backup'
import { storage } from '../src/core/db'
import type { Disk, Vault } from '../src/core/model'
import { Notebook } from '../src/core/store'
import { exportVault } from '../src/core/transfer'
import { cardId, deckText, progressId, schedule } from '../src/study/decks'

// Folders that open without a browser's permission.
const disks = vi.hoisted(() => new Map<string, unknown>())
vi.mock('../src/core/disk', async (original) => {
  const real = await original<typeof import('../src/core/disk')>()
  return {
    ...real,
    openDisk: async (vault: Vault) => disks.get(vault.id) ?? real.openDisk(vault),
  }
})

const full = () => new DOMException('Full', 'QuotaExceededError')
const start = async () => {
  const book = await Notebook.open()
  await book.createVault('Durable ' + crypto.randomUUID())
  const id = book.create('', 'Plan', 'First')
  await book.flush()
  return { book, id, vault: book.state().vault.id }
}
const note = (book: Notebook, id: string) => book.state().notes.find((n) => n.id === id)!
// Only the calls for one key misbehave. The rest reach the database.
function intercept(method: 'get' | 'set' | 'remove', key: string, act: () => Promise<unknown>) {
  const real = storage[method] as (...args: unknown[]) => Promise<unknown>
  return vi
    .spyOn(storage, method)
    .mockImplementation(((...args: unknown[]) =>
      args[0] === key ? act().then(() => real(...args)) : real(...args)) as never)
}

describe('the last opened vault', () => {
  it('is only a preference: notes open, export and switch without it', async () => {
    const { vault, id } = await start()
    const set = intercept('set', 'lastVault', () => Promise.reject(full()))
    const book = await Notebook.open()
    expect(set).toHaveBeenCalledWith('lastVault', vault)
    expect(book.state().error).toBeUndefined()
    expect(note(book, id).text).toBe('First')
    expect((await makeArchive(book)).length).toBeGreaterThan(0)
    await book.createVault('Another')
    expect(book.state().vault.name).toBe('Another')
    await book.switchVault(vault)
    expect(note(book, id).text).toBe('First')
  })
  it('opens a vault when the preference cannot be read', async () => {
    await start()
    intercept('get', 'lastVault', () => Promise.reject(new Error('Unreadable')))
    const book = await Notebook.open()
    expect(book.state().error).toBeUndefined()
    expect(book.state().vault).toBeDefined()
  })
})

describe('study progress from an earlier version', () => {
  const cards = [
    { question: 'One?', answer: 'Uno' },
    { question: 'Two?', answer: 'Due' },
  ]
  const old = schedule(undefined, 'good', 100)
  const deck = async () => {
    const { book, vault } = await start()
    const id = book.create('Study', 'Counting', deckText({ kind: 'flashcards', cards }))
    await book.flush()
    const key = 'study:' + vault
    await storage.set(key, Object.fromEntries(cards.map((c) => [progressId(id, c), old])))
    return { id, key }
  }
  const both = Object.fromEntries(cards.map((c) => [cardId(c), old]))

  it('keeps its record when the notes cannot be saved, and moves on Retry', async () => {
    const { id, key } = await deck()
    vi.spyOn(storage, 'commit').mockRejectedValueOnce(full())
    const book = await Notebook.open()
    expect(book.state().error).toMatch(/Storage is full.*earlier study progress/)
    expect(await storage.get(key)).toBeDefined()
    expect(note(book, id).reviews).toEqual(both)

    // Saving works again. What is left is the record that hasn't gone yet.
    const plan = book.state().notes.find((n) => n.path === 'Plan.md')!
    book.edit(plan.id, 'Second')
    await book.flush()
    expect(book.state().error).toMatch(/^Your earlier study progress/)
    expect(await book.prepareClose()).toBe(true)
    await book.retrySave()
    expect(book.state().error).toBeUndefined()
    expect(await storage.get(key)).toBeUndefined()
    expect(note(await Notebook.open(), id).reviews).toEqual(both)
  })
  it('opens the notes when the record cannot be read, and loses no grade later', async () => {
    const { id, key } = await deck()
    const get = intercept('get', key, () => Promise.reject(new Error('Unreadable')))
    const book = await Notebook.open()
    expect(book.state().error).toMatch(/earlier study progress/)
    book.review(id, cardId(cards[0]), 'easy')
    await book.flush()
    get.mockRestore()
    expect(await storage.get(key)).toBeDefined()

    const next = await Notebook.open()
    expect(next.state().error).toBeUndefined()
    expect(note(next, id).reviews?.[cardId(cards[0])].last).toBeGreaterThan(old.last)
    expect(note(next, id).reviews?.[cardId(cards[1])]).toEqual(old)
    expect(await storage.get(key)).toBeUndefined()
  })
  it('exports everything else when the record cannot be read, and says so', async () => {
    const { id, key } = await deck()
    const get = intercept('get', key, () => Promise.reject(new Error('Unreadable')))
    const book = await Notebook.open()
    book.review(id, cardId(cards[0]), 'easy')
    await book.flush()
    const graded = note(book, id).reviews
    // Nobody can make a partial backup without hearing of it.
    await expect(makeArchive(book)).rejects.toThrow('Unreadable')

    vi.stubGlobal('document', { createElement: () => ({ click() {} }) })
    const url = vi.spyOn(URL, 'createObjectURL')
    try {
      await expect(exportVault(book)).rejects.toThrow(/could not be read, so it is not included/)
      const zip = new File([url.mock.calls[0][0] as Blob], 'Partial.zip')
      const partial = await restoreArchive(zip)
      expect(partial.notes.map((n) => n.path).sort()).toEqual(['Plan.md', 'Study/Counting.md'])
      expect(partial.notes.find((n) => n.path === 'Plan.md')!.text).toBe('First')
      const study = partial.notes.find((n) => n.path === 'Study/Counting.md')!
      expect(study.text).toBe(note(book, id).text)
      expect(study.reviews).toEqual(graded)

      get.mockRestore()
      expect(await exportVault(book)).toBe(true)
      const whole = await restoreArchive(new File([url.mock.calls[1][0] as Blob], 'Whole.zip'))
      expect(whole.notes.find((n) => n.path === study.path)!.reviews).toEqual({
        ...graded,
        [cardId(cards[1])]: old,
      })
    } finally {
      vi.unstubAllGlobals()
    }
  })
  it('is no unsaved work, but holds sync until it has moved', async () => {
    const { id, key } = await deck()
    const remove = intercept('remove', key, () => Promise.reject(new Error('Busy')))
    const book = await Notebook.open()
    expect(book.state().error).toMatch(/earlier study progress/)
    expect(book.blocked).toBe(false)
    expect(book.availableForSync()).toBe(false)
    vi.spyOn(storage, 'commit').mockRejectedValueOnce(full())
    book.edit(id, 'Unsaved')
    await book.flush()
    expect(book.blocked).toBe(true)
    remove.mockRestore()
    await book.retrySave()
    expect(book.blocked).toBe(false)
    expect(book.availableForSync()).toBe(true)
  })
  it('lets somebody go to another vault meanwhile', async () => {
    const { key } = await deck()
    intercept('remove', key, () => Promise.reject(new Error('Busy')))
    const book = await Notebook.open()
    expect(book.state().error).toMatch(/earlier study progress/)
    await book.createVault('Elsewhere')
    expect(book.state().error).toBeUndefined()
    expect(await storage.get(key)).toBeDefined()
  })
})

it('keeps every note and its history when a check lands inside a switch', async () => {
  const { book, id, vault } = await start()
  book.edit(id, 'Second', true)
  await book.flush()
  await book.createVault('Target')
  const target = book.state().vault.id
  const other = book.create('', 'Letter', 'Dear')
  await book.flush()
  book.edit(other, 'Dear Ada', true)
  await book.flush()
  await book.switchVault(vault)
  // At the same revision, one vault's shelf can pass for the other's.
  const revision = async (key: string) => (await storage.shelf(key))!.generation
  while ((await revision(vault)) !== (await revision(target))) {
    if ((await revision(vault)) > (await revision(target))) {
      const { vault: saved, generation } = (await storage.shelf(target))!
      await storage.commit(generation, saved, [], [])
    } else {
      book.setLinkUpdates(!book.state().vault.updateLinks)
      await book.flush()
    }
  }
  const before = await Promise.all([storage.shelf(vault), storage.shelf(target)])
  const history = await Promise.all([storage.history(id), storage.history(other)])
  expect(history.map((list) => list.map((v) => v.text))).toEqual([['First'], ['Dear']])

  let release!: () => void
  const held = new Promise<void>((done) => (release = done))
  const get = intercept('get', 'study:' + target, () => held)
  const switching = book.switchVault(target)
  await vi.waitFor(() => expect(get).toHaveBeenCalledWith('study:' + target))
  await book.catchUp()
  release()
  await switching

  expect(book.state().error).toBeUndefined()
  expect(book.state().vault.id).toBe(target)
  expect(note(book, other).text).toBe('Dear Ada')
  expect(await Promise.all([storage.shelf(vault), storage.shelf(target)])).toEqual(before)
  expect(await Promise.all([storage.history(id), storage.history(other)])).toEqual(history)
})

describe('a save that failed', () => {
  it('is forgotten after the next one reaches the database', async () => {
    const { book, id } = await start()
    vi.spyOn(storage, 'commit').mockRejectedValueOnce(full())
    vi.spyOn(storage, 'checkpoint').mockRejectedValueOnce(full())
    book.edit(id, 'Second', true)
    await book.flush()
    expect(book.state().error).toMatch(/^Storage is full[^.]*\.[^.]*\.$/)
    const accepted = (await storage.shelf(book.state().vault.id))!.notes[0].modified
    expect(book.savedModified(id)).toBe(accepted)
    book.edit(id, 'Third')
    await book.flush()
    expect(book.state().error).toBeUndefined()
    expect(book.availableForSync()).toBe(true)
    expect(book.savedModified(id)).toBe(note(book, id).modified)
    expect(book.savedModified('missing')).toBeUndefined()
    expect(note(await Notebook.open(), id).text).toBe('Third')
  })
  it('takes no other trouble with it, and refusing twice keeps it', async () => {
    const { book, id } = await start()
    book.fail(new Error('The folder is read-only.'))
    vi.spyOn(storage, 'commit').mockRejectedValueOnce(full()).mockRejectedValueOnce(full())
    book.edit(id, 'Second')
    await book.flush()
    book.edit(id, 'Third')
    await book.flush()
    expect(book.state().error).toMatch(/read-only.*Storage is full/)
    book.edit(id, 'Fourth')
    await book.flush()
    expect(book.state().error).toBe('The folder is read-only.')
    expect(await book.prepareClose()).toBe(false)
  })
})

it('stays with words that were refused while the next vault was opening', async () => {
  const { book, id, vault } = await start()
  await book.createVault('Next')
  const next = book.state().vault.id
  await book.switchVault(vault)
  const real = storage.shelf
  let held = false
  vi.spyOn(storage, 'shelf').mockImplementation(async (key, known) => {
    const shelf = await real(key, known)
    if (key === next && !held) {
      held = true
      vi.spyOn(storage, 'commit').mockRejectedValueOnce(full())
      book.edit(id, 'Second')
      // The next vault is handed over only once nothing is left running here.
      await vi.waitFor(() =>
        expect(book.state()).toMatchObject({
          busy: false,
          error: expect.stringMatching(/^Storage is full/),
        }),
      )
    }
    return shelf
  })
  await expect(book.switchVault(next)).rejects.toThrow(/before switching/)
  expect(held).toBe(true)
  expect(book.state().vault.id).toBe(vault)
  expect(book.state().error).toMatch(/^Storage is full/)
  expect(note(book, id).text).toBe('Second')
  expect(book.unsaved().map((n) => n.id)).toEqual([id])

  await book.retrySave()
  expect(book.state().error).toBeUndefined()
  await book.switchVault(next)
  expect(book.state()).toMatchObject({ vault: { id: next }, notes: [] })
  expect((await real(vault))!.notes.find((n) => n.id === id)!.text).toBe('Second')
})

describe('a check that could not read the database', () => {
  it('is over once the next one can, though nothing has changed', async () => {
    const { book, vault } = await start()
    const other = (await Notebook.open()).state().vaults.find((v) => v.id !== vault)!
    const { generation } = (await storage.shelf(vault))!
    vi.spyOn(storage, 'shelf').mockRejectedValueOnce(new Error('Unreadable'))
    await expect(book.catchUp()).rejects.toThrow('Unreadable')
    expect(book.state().error).toBe('Unreadable')
    expect(book.availableForSync()).toBe(false)
    await book.catchUp()
    expect(book.state().error).toBeUndefined()
    expect(book.availableForSync()).toBe(true)
    expect((await storage.shelf(vault))!.generation).toBe(generation)
    await book.switchVault(other.id)
    expect(book.state().vault.id).toBe(other.id)
  })
  it('does not end while an edit is still refused', async () => {
    const { book, id } = await start()
    vi.spyOn(storage, 'commit').mockRejectedValue(full())
    book.edit(id, 'Second')
    await book.flush()
    await expect(book.catchUp()).rejects.toThrow(/Storage is full/)
    expect(book.state().error).toMatch(/Storage is full/)
    expect(book.unsaved()).toHaveLength(1)
  })
})

describe('a version that the history refused', () => {
  const texts = async (id: string) => (await storage.history(id)).map((v) => v.text)
  // The history refuses one note until it is told otherwise.
  function refuse(id: string) {
    const real = storage.checkpoint
    return vi
      .spyOn(storage, 'checkpoint')
      .mockImplementation((n, force) => (n.id === id ? Promise.reject(full()) : real(n, force)))
  }
  it('waits through the edits of another note, and Retry puts it back', async () => {
    const { book, id } = await start()
    const other = book.create('', 'Other', 'Calm')
    await book.flush()
    const checkpoint = refuse(id)
    book.edit(id, 'Second')
    await book.flush()
    book.edit(other, 'Calmer', true)
    await book.flush()
    expect(await texts(other)).toEqual(['Calm'])
    expect(book.state().error).toMatch(/Storage is full/)
    await book.retrySave()
    expect(book.state().error).toMatch(/Storage is full/)
    checkpoint.mockRestore()
    await book.retrySave()
    expect(book.state().error).toBeUndefined()
    expect(await texts(id)).toEqual(['First'])
  })
  it('goes before the later ones at the next edit, each of them once', async () => {
    const { book, id } = await start()
    const checkpoint = refuse(id)
    for (const text of ['Second', 'Third', 'Fourth']) book.edit(id, text, true)
    // Only words that were a version of their own wait, not every keystroke.
    for (const text of ['Fourth.', 'Fourth..']) book.edit(id, text)
    await book.flush()
    expect(await texts(id)).toEqual([])
    checkpoint.mockRestore()
    const written = vi.spyOn(storage, 'checkpoint')
    book.edit(id, 'Fifth')
    await book.flush()
    expect(written.mock.calls.map(([n]) => n.text)).toEqual(['First', 'Second', 'Third'])
    expect((await texts(id)).sort()).toEqual(['First', 'Second', 'Third'])
    expect(book.state().error).toBeUndefined()
  })
  it('keeps the earliest when there are very many', async () => {
    const { book, id } = await start()
    const checkpoint = refuse(id)
    for (let i = 0; i < 30; i++) book.edit(id, 'Edit ' + i, true)
    await book.flush()
    checkpoint.mockRestore()
    await book.retrySave()
    const kept = await texts(id)
    expect(kept).toHaveLength(20)
    expect(kept).toContain('First')
  })
  it('keeps its vault open, and is never told in another', async () => {
    const { book, id, vault } = await start()
    const other = (await Notebook.open()).state().vaults.find((v) => v.id !== vault)!
    let refuseNow!: (e: unknown) => void
    const real = storage.checkpoint
    const checkpoint = vi
      .spyOn(storage, 'checkpoint')
      .mockImplementationOnce(() => new Promise((_, reject) => (refuseNow = reject)))
    book.edit(id, 'Second')
    const leaving = book.switchVault(other.id)
    refuseNow(full())
    await expect(leaving).rejects.toThrow(/before switching/)
    expect(book.state().vault.id).toBe(vault)
    expect(book.state().error).toMatch(/Storage is full/)
    checkpoint.mockImplementation(real)
    await book.retrySave()
    await book.switchVault(other.id)
    expect(book.state().error).toBeUndefined()
    expect(await texts(id)).toEqual(['First'])
  })
  it('goes with a note that is deleted for good', async () => {
    const { book, id } = await start()
    const checkpoint = refuse(id)
    book.edit(id, 'Second')
    book.trash(note(book, id))
    await book.purge(note(book, id))
    expect(book.state().error).toBeUndefined()
    checkpoint.mockRestore()
    await book.flush()
    expect(await texts(id)).toEqual([])
  })
})

describe('leaving a folder while it is read', () => {
  type Scan = Awaited<ReturnType<Disk['scan']>>
  const found = (path: string): Scan => ({
    files: [{ path, text: path, modified: 1 }],
    skipped: 0,
  })
  async function folder(name: string) {
    const vault: Vault = { id: crypto.randomUUID(), kind: 'folder', name, folders: [] }
    const scan = vi.fn(async () => found(name + '.md'))
    disks.set(vault.id, { scan } as unknown as Disk)
    await storage.initialize(vault, [])
    return { id: vault.id, scan }
  }
  async function reading() {
    const [here, there] = [await folder('Here'), await folder('There')]
    const book = await Notebook.open()
    await book.switchVault(here.id)
    let done!: (result: Scan) => void, fail!: (e: unknown) => void
    here.scan.mockImplementationOnce(
      () => new Promise<Scan>((resolve, reject) => ([done, fail] = [resolve, reject])),
    )
    void book.refresh()
    await vi.waitFor(() => expect(here.scan).toHaveBeenCalledTimes(2))
    return { book, here, there, done, fail }
  }
  const paths = (book: Notebook) => book.state().notes.map((n) => n.path)

  it('waits for the pass, then reads the next folder', async () => {
    const { book, there, done } = await reading()
    const leaving = book.switchVault(there.id)
    await new Promise((go) => setTimeout(go, 10))
    expect(there.scan).not.toHaveBeenCalled()
    done(found('Here.md'))
    await leaving
    expect(book.state().vault.id).toBe(there.id)
    expect(there.scan).toHaveBeenCalledTimes(1)
    expect(paths(book)).toEqual(['There.md'])
    expect(book.state().error).toBeUndefined()
  })
  it('stays when the pass fails, and goes once the folder can be read', async () => {
    const { book, here, there, fail } = await reading()
    const leaving = book.switchVault(there.id)
    fail(new Error('The drive is gone.'))
    await expect(leaving).rejects.toThrow(/before switching/)
    expect(book.state()).toMatchObject({ vault: { id: here.id }, error: 'The drive is gone.' })
    await book.retrySave()
    await book.switchVault(there.id)
    expect(paths(book)).toEqual(['There.md'])
    expect(book.state().error).toBeUndefined()
  })
  it('waits also for a pass that began while the next vault was opening', async () => {
    const [here, there] = [await folder('Here'), await folder('There')]
    const book = await Notebook.open()
    await book.switchVault(here.id)
    const real = storage.shelf
    let pass: Promise<void> | undefined
    vi.spyOn(storage, 'shelf').mockImplementation(async (id, known) => {
      if (id === there.id) pass ??= book.refresh()
      return real(id, known)
    })
    await book.switchVault(there.id)
    expect(pass).toBeDefined()
    expect(here.scan).toHaveBeenCalledTimes(2)
    expect(there.scan).toHaveBeenCalledTimes(1)
    expect(paths(book)).toEqual(['There.md'])
  })
})
