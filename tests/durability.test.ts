import { describe, expect, it, vi } from 'vitest'
import { makeArchive } from '../src/core/backup'
import { storage } from '../src/core/db'
import { Notebook } from '../src/core/store'
import { cardId, deckText, progressId, schedule } from '../src/study/decks'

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
