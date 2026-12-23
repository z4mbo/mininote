import { beforeEach, describe, expect, it, vi } from 'vitest'
import { storage } from '../src/core/db'
import { makeNote, type Note } from '../src/core/model'
import { Notebook } from '../src/core/store'
import { lateWords } from '../src/workspace/late'

const KEY = 'mini:late'
let shelf: Map<string, string>
let quota: number
beforeEach(() => {
  shelf = new Map()
  quota = Infinity
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => shelf.get(key) ?? null,
    setItem(key: string, value: string) {
      if (value.length > quota) throw new DOMException('Full', 'QuotaExceededError')
      shelf.set(key, value)
    },
  })
})
const records = () => JSON.parse(shelf.get(KEY) ?? '[]') as unknown[][]
const leave = (list: unknown[]) => shelf.set(KEY, JSON.stringify(list))

// A page as the workspace runs it.
async function visit() {
  const book = await Notebook.open()
  const late = lateWords(book)
  book.subscribe(late.release)
  return { book, late }
}
type Page = Awaited<ReturnType<typeof visit>>
async function start() {
  const first = await Notebook.open()
  await first.createVault('Late ' + crypto.randomUUID())
  const id = first.create('', 'Letter', 'Saved words')
  await first.flush()
  return { ...(await visit()), id, vault: first.state().vault.id }
}
const at = ({ book }: Page, id: string) => book.state().notes.find((n) => n.id === id)
const copies = ({ book }: Page) => book.state().notes.filter((n) => n.path.includes('(local copy)'))
const pause = () => new Promise((done) => setTimeout(done, 10))
const full = () => new DOMException('Full', 'QuotaExceededError')
// The page closes while its database takes nothing more.
async function interrupted(page: Page, write: () => void) {
  const commit = vi.spyOn(storage, 'commit').mockRejectedValue(full())
  write()
  // A flush ends at the first refusal. The saves behind it are refused too.
  await page.book.flush()
  await pause()
  page.late.hold()
  commit.mockRestore()
  expect(page.book.unsaved().length).toBeGreaterThan(0)
}
async function reopen() {
  const page = await visit()
  await page.late.recover()
  await page.book.flush()
  return page
}

describe('words written as the page closed', () => {
  it('keeps the record while the save is refused, and lets go once it is taken', async () => {
    const page = await start()
    await interrupted(page, () => page.book.edit(page.id, 'Last words'))
    const before = shelf.get(KEY)
    expect(records()).toHaveLength(1)

    const commit = vi.spyOn(storage, 'commit').mockRejectedValue(full())
    const next = await reopen()
    expect(at(next, page.id)!.text).toBe('Last words')
    expect(next.book.state().error).toBeTruthy()
    expect(shelf.get(KEY)).toBe(before)

    // Neither does it go while a save is still on its way.
    commit.mockRestore()
    const write = storage.commit
    let go = () => {}
    const gate = new Promise<void>((done) => (go = done))
    vi.spyOn(storage, 'commit').mockImplementation(async (...args) => {
      await gate
      return write(...args)
    })
    const retry = next.book.retrySave()
    await pause()
    expect(shelf.get(KEY)).toBe(before)
    go()
    await retry
    expect(records()).toEqual([])
    expect(at(await visit(), page.id)!.text).toBe('Last words')
  })

  it('drops the record of a page that stayed, so a deleted note stays deleted', async () => {
    const page = await start()
    const { book, late, id } = page
    book.edit(id, 'Nearly left')
    late.hold()
    late.hold()
    expect(records()).toHaveLength(1)
    await book.flush()
    expect(records()).toEqual([])
    book.trash(at(page, id)!)
    await book.purge(at(page, id)!)
    expect(at(await reopen(), id)).toBeUndefined()
  })

  it('leaves the records of other tabs and vaults alone, also for the same note', async () => {
    const page = await start()
    const other = [
      [page.vault, { ...at(page, page.id)!, text: 'Another tab' }, 1, 'other-copy'],
      ['another vault', makeNote('Elsewhere.md', 'Elsewhere')],
    ]
    leave(other)
    page.book.edit(page.id, 'This tab')
    page.late.hold()
    expect(records()).toHaveLength(3)
    await page.book.flush()
    expect(records()).toEqual(other)
  })
})

describe('when there is little room', () => {
  it('saves what fits after the open note, and keeps the older record of what does not', async () => {
    const page = await start()
    const { book, late, id } = page
    leave([['another vault', makeNote('Elsewhere.md', 'Elsewhere')]])
    const small = book.create('', 'Small', '')
    const large = book.create('', 'Large', '')
    await book.flush()
    book.select(large)
    await interrupted(page, () => book.edit(large, 'Large, early'))
    expect(records()).toHaveLength(2)

    quota = shelf.get(KEY)!.length + 1500
    await interrupted(page, () => {
      book.edit(large, 'x'.repeat(5000))
      book.edit(id, 'y'.repeat(4000))
      book.edit(small, 'Small words')
    })
    const texts = () => records().map((r) => (r[1] as Note).text)
    expect(texts()).toEqual(['Elsewhere', 'Large, early', 'Small words'])

    // With room for one of the two, the open note is the one.
    quota += 5000
    late.hold()
    expect(texts()).toContain('x'.repeat(5000))
    expect(texts()).not.toContain('Large, early')
    expect(texts()).not.toContain('y'.repeat(4000))
    quota = Infinity
    late.hold()
    expect(texts()).toHaveLength(4)
  })
})

describe('when the saved note has changed', () => {
  it.each(['before', 'after'])('keeps both, once, if that was %s the late words', async (when) => {
    const page = await start()
    const { id } = page
    const elsewhere = await visit()
    const there = async () => {
      await pause()
      elsewhere.book.edit(id, 'Written there')
      await elsewhere.book.flush()
      await pause()
    }
    if (when === 'before') await there()
    await interrupted(page, () => page.book.edit(id, 'Written here'))
    if (when === 'after') await there()
    const left = shelf.get(KEY)!
    const [a, b] = await Promise.all([visit(), visit()])
    await Promise.all([a.late.recover(), b.late.recover()])
    await a.late.recover()
    await Promise.all([a.book.flush(), b.book.flush()])
    expect(records()).toEqual([])
    // The record comes back, as if the page had closed before it could go.
    shelf.set(KEY, left)
    const c = await reopen()
    expect(at(c, id)!.text).toBe('Written there')
    expect(copies(c).map((n) => [n.path, n.text])).toEqual([
      ['Letter (local copy).md', 'Written here'],
    ])
    expect(a.book.state().warning).toContain('separate local copy')
    expect(records()).toEqual([])
  })
  it('never writes over a note that another record was just read into', async () => {
    const page = await start()
    const twin = await visit()
    await interrupted(page, () => page.book.edit(page.id, 'First tab'))
    await interrupted(twin, () => twin.book.edit(page.id, 'Second tab'))
    const next = await reopen()
    expect([at(next, page.id)!.text, copies(next)[0].text]).toEqual(['First tab', 'Second tab'])
    expect(records()).toEqual([])
  })
  it('keeps both when the old version can’t go to the history first', async () => {
    const page = await start()
    await interrupted(page, () => page.book.edit(page.id, 'Last words'))
    const checkpoint = vi.spyOn(storage, 'checkpoint').mockRejectedValue(full())
    const commit = vi.spyOn(storage, 'commit').mockRejectedValue(full())
    const next = await visit()
    await next.late.recover()
    await next.book.flush()
    expect(at(next, page.id)!.text).toBe('Saved words')
    expect(copies(next)[0].text).toBe('Last words')
    expect(records()).toHaveLength(1)
    commit.mockRestore()
    checkpoint.mockRestore()
    await next.book.retrySave()
    expect(records()).toEqual([])
    expect(copies(await reopen())).toHaveLength(1)
  })
})

describe('what a record can say', () => {
  it('writes on when the late words have the very time of the saved ones', async () => {
    const page = await start()
    const saved = at(page, page.id)!
    leave([[page.vault, { ...saved, text: 'Same moment' }, saved.modified, 'copy']])
    const next = await reopen()
    expect(at(next, page.id)!.text).toBe('Same moment')
    expect(copies(next)).toEqual([])
    expect((await storage.history(page.id)).map((v) => v.text)).toContain('Saved words')
  })
  it('brings back new notes, names, folders and the trash', async () => {
    const page = await start()
    const { book, id } = page
    const thrown = book.create('', 'Thrown', 'Away')
    const linking = book.create('', 'Linking', 'See [[Letter]]')
    const second = book.create('', 'Second', '2')
    const first = book.create('', 'First', '1')
    await book.flush()
    let added = ''
    await interrupted(page, () => {
      book.rename(at(page, id)!, 'Postcard', 'Travel')
      added = book.create('', 'Letter', 'A new letter')
      book.edit(linking, at(page, linking)!.text + ' and more')
      book.favorite(at(page, linking)!)
      book.trash(at(page, thrown)!)
      book.rename(at(page, second)!, 'Third')
      book.rename(at(page, first)!, 'Second')
    })
    const text = at(page, linking)!.text
    const next = await reopen()
    expect(at(next, id)!.path).toBe('Travel/Postcard.md')
    expect(at(next, added)).toMatchObject({ path: 'Letter.md', text: 'A new letter' })
    expect(at(next, linking)).toMatchObject({ text, favorite: true })
    expect(at(next, thrown)!.trashed).toBeTruthy()
    expect([at(next, first)!.path, at(next, second)!.path]).toEqual(['Second.md', 'Third.md'])
    expect(copies(next)).toEqual([])
    expect(records()).toEqual([])
  })
  it('leaves the words as they were written when a name comes back', async () => {
    const page = await start()
    const linking = page.book.create('', 'Linking', 'See [[Letter]]')
    await page.book.flush()
    await interrupted(page, () => {
      page.book.rename(at(page, page.id)!, 'Postcard')
      page.book.edit(linking, 'No longer [[Letter]]')
    })
    const next = await reopen()
    expect(at(next, page.id)!.path).toBe('Postcard.md')
    expect(at(next, linking)!.text).toBe('No longer [[Letter]]')
  })
  it('reads the records of earlier versions, and passes over what is no record', async () => {
    const page = await start()
    const saved = at(page, page.id)!
    const broken = [null, 7, [page.vault], [page.vault, { id: page.id, text: 3 }]]
    const old = [page.vault, { ...saved, text: 'Newer', modified: saved.modified + 1 }]
    leave([...broken, old, [page.vault, makeNote('Fresh.md', 'Fresh')]])
    const next = await reopen()
    expect(at(next, page.id)!.text).toBe('Newer')
    expect(next.book.state().notes.some((n) => n.path === 'Fresh.md')).toBe(true)
    expect(records()).toEqual(broken)
  })
  it('puts an older record in the history, and only then lets it go', async () => {
    const page = await start()
    const saved = at(page, page.id)!
    leave([[page.vault, { ...saved, text: 'Older', modified: saved.modified - 1 }]])
    let kept = 0
    const checkpoint = storage.checkpoint
    vi.spyOn(storage, 'checkpoint').mockImplementation(async (...args) => {
      await checkpoint(...args)
      kept = records().length
    })
    const next = await reopen()
    expect(kept).toBe(1)
    expect(records()).toEqual([])
    expect(at(next, page.id)!.text).toBe('Saved words')
    expect((await storage.history(page.id)).map((v) => v.text)).toContain('Older')
  })
  it('keeps an older record when the history refuses it', async () => {
    const page = await start()
    const saved = at(page, page.id)!
    leave([[page.vault, { ...saved, text: 'Older', modified: saved.modified - 1 }]])
    vi.spyOn(storage, 'checkpoint').mockRejectedValue(full())
    vi.spyOn(storage, 'commit').mockRejectedValue(full())
    const next = await reopen()
    expect(records()).toHaveLength(1)
    expect(at(next, page.id)!.text).toBe('Saved words')
    expect(copies(next)[0].text).toBe('Older')
  })
})
