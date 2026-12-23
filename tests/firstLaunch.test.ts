import { beforeEach, expect, it, vi } from 'vitest'
import { IDBFactory } from 'fake-indexeddb'

// Every test is a browser that has never opened Mininote.
let Notebook: typeof import('../src/core/store').Notebook
let storage: typeof import('../src/core/db').storage
beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory()
  vi.resetModules()
  ;({ Notebook } = await import('../src/core/store'))
  ;({ storage } = await import('../src/core/db'))
})
const paths = (book: InstanceType<typeof Notebook>) => book.state().notes.map((n) => n.path)

it('creates only one initial notebook during a simultaneous first launch', async () => {
  const [a, b] = await Promise.all([Notebook.open(), Notebook.open()])
  expect(a.state().vault.id).toBe(b.state().vault.id)
  expect(a.state().active).toBe(b.state().active)
  expect((await storage.vaults()).length).toBe(1)
  expect(paths(a)).toContain('Welcome to Mininote.md')
})
it('agrees on one notebook when an explorer and a writer arrive together', async () => {
  const [a, b] = await Promise.all([Notebook.open(), Notebook.open(true)])
  expect(await storage.vaults()).toHaveLength(1)
  expect(a.state().vault.id).toBe(b.state().vault.id)
  expect(paths(a)).toEqual(paths(b))
})
it('opens a clean Personal notebook to write in, and it stays empty when called off', async () => {
  const book = await Notebook.open(true)
  expect(book.state()).toMatchObject({ notes: [], active: null, vault: { name: 'Personal' } })
  expect(book.state().error).toBeUndefined()
  for (const blank of [false, true]) expect(paths(await Notebook.open(blank))).toEqual([])
  expect(await storage.vaults()).toHaveLength(1)
})
it('keeps exactly the first note that was written', async () => {
  const book = await Notebook.open(true)
  book.create('', 'Lemon pasta', '## Ingredients')
  await book.flush()
  const next = await Notebook.open()
  expect(paths(next)).toEqual(['Lemon pasta.md'])
  expect(next.state().active).toBe(next.state().notes[0].id)
})
it('starts a first template with that one note', async () => {
  const book = await Notebook.open(true)
  const { starterFor } = await import('../src/core/starters')
  const { fillTemplate } = await import('../src/core/templates')
  const { makeNote } = await import('../src/core/model')
  const { text, art } = starterFor('daily-journal')!
  book.addNotes([makeNote('Monday.md', fillTemplate(text, 'Monday', '', {}), { cover: art })])
  await book.flush()
  const { notes } = (await Notebook.open()).state()
  expect(notes).toHaveLength(1)
  expect(notes[0]).toMatchObject({ path: 'Monday.md', cover: art })
})
it('never empties a notebook that already has notes', async () => {
  const before = (await Notebook.open()).state().notes
  expect((await Notebook.open(true)).state().notes).toHaveLength(before.length)
})
