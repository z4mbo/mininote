import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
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
const notes = ({ book }: Page) =>
  book
    .state()
    .notes.map(({ id, path, text }) => ({ id, path, text }))
    .sort((a, b) => a.id.localeCompare(b.id))
// Two edits in the same millisecond would pass for one.
const tick = () => vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 1000)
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
// The page closes once the database has its first write, but before it hears so.
async function unheard(page: Page, first: () => void, then: () => void) {
  const write = storage.commit
  let land = () => {}
  let hear = () => {}
  const landed = new Promise<void>((done) => (land = done))
  const heard = new Promise<void>((done) => (hear = done))
  const commit = vi.spyOn(storage, 'commit').mockImplementation(async (...args) => {
    const taken = await write(...args)
    land()
    await heard
    return taken
  })
  onTestFinished(async () => {
    hear()
    await page.book.flush()
  })
  tick()
  first()
  await landed
  tick()
  then()
  page.late.hold()
  commit.mockRestore()
  expect(records()).not.toEqual([])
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

  it('gives the room of a shortened open note to another one', async () => {
    const page = await start()
    const { book, id } = page
    const elsewhere = makeNote('Elsewhere.md', 'Elsewhere')
    leave([['another vault', elsewhere]])
    const others = [book.create('', 'One', '1'), book.create('', 'Two', '2')]
    book.select(id)
    await book.flush()
    await interrupted(page, () => {
      book.edit(id, 'x'.repeat(5000))
      for (const other of others) book.edit(other, 'Early')
    })
    quota = shelf.get(KEY)!.length + 300
    await interrupted(page, () => {
      book.edit(id, 'short')
      for (const other of others) book.edit(other, 'y'.repeat(4000))
    })

    // Either of the others may be the one that fits.
    const kept = records().map((r) => r[1] as Note)
    expect(kept.map((n) => n.id).sort()).toEqual([elsewhere.id, id, ...others].sort())
    expect(kept.find((n) => n.id === id)!.text).toBe('short')
    expect(kept.map((n) => n.text.length).sort((a, b) => a - b)).toEqual([5, 5, 9, 4000])
    await reopen()
    const again = await visit()
    for (const n of kept) if (n.id !== elsewhere.id) expect(at(again, n.id)!.text).toBe(n.text)
    expect(records()).toEqual([['another vault', elsewhere]])
  })
})

describe('when the page never heard that a save went through', () => {
  type Write = (page: Awaited<ReturnType<typeof start>>) => void
  it.each<[string, Write, Write]>([
    [
      'more words',
      ({ book, id }) => book.edit(id, 'Saved words and'),
      ({ book, id }) => book.edit(id, 'Saved words and more'),
    ],
    [
      'the first words of a new note',
      ({ book }) => book.create('', 'Fresh'),
      ({ book }) => book.edit(book.state().active!, 'First words'),
    ],
    [
      'only a new name',
      ({ book, id }) => book.edit(id, 'Other words'),
      (page) => page.book.rename(at(page, page.id)!, 'Postcard'),
    ],
  ])('takes %s as the next version, not as a conflict', async (_, first, then) => {
    const page = await start()
    await unheard(
      page,
      () => first(page),
      () => then(page),
    )
    const next = await reopen()
    expect(notes(await visit())).toEqual(notes(page))
    expect(next.book.state().warning).toBeUndefined()
    expect(records()).toEqual([])
  })
  it('still keeps both when another tab wrote on that save', async () => {
    const page = await start()
    const { book, id } = page
    await unheard(
      page,
      () => book.edit(id, 'Saved words and'),
      () => book.edit(id, 'Written here'),
    )
    const elsewhere = await visit()
    tick()
    elsewhere.book.edit(id, 'Written there')
    await elsewhere.book.flush()
    await reopen()
    const again = await visit()
    expect(at(again, id)!.text).toBe('Written there')
    expect(copies(again).map((n) => n.text)).toEqual(['Written here'])
    expect(records()).toEqual([])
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
  it('brings back a grade, beside that of another tab', async () => {
    const page = await start()
    const { id } = page
    const elsewhere = await visit()
    await interrupted(page, () => page.book.review(id, 'one', 'good'))
    elsewhere.book.review(id, 'two', 'easy')
    await elsewhere.book.flush()
    await reopen()
    expect(at(await visit(), id)!.reviews).toEqual({
      ...at(page, id)!.reviews,
      ...at(elsewhere, id)!.reviews,
    })
    expect(records()).toEqual([])
  })
  it('takes a restored note out of the trash again', async () => {
    const page = await start()
    const { book, id } = page
    book.trash(at(page, id)!)
    await book.flush()
    await interrupted(page, () => book.restore(at(page, id)!))
    await reopen()
    const again = await visit()
    expect(at(again, id)!.trashed).toBeUndefined()
    expect(notes(again)).toEqual(notes(page))
    expect(records()).toEqual([])
  })
  it('leaves a note in the trash that another tab threw away', async () => {
    const page = await start()
    const elsewhere = await visit()
    await interrupted(page, () => page.book.favorite(at(page, page.id)!))
    elsewhere.book.trash(at(elsewhere, page.id)!)
    await elsewhere.book.flush()
    await reopen()
    expect(at(await visit(), page.id)!.trashed).toBeTruthy()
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

describe('what each side changed', () => {
  // Somebody else saves while this page can't, and then it is read back.
  async function beside(here: (page: Started) => void, there: (page: Page, id: string) => void) {
    const page = await start()
    const elsewhere = await visit()
    await interrupted(page, () => here(page))
    there(elsewhere, page.id)
    await elsewhere.book.flush()
    await reopen()
    return { page, elsewhere, again: await visit() }
  }
  type Started = Awaited<ReturnType<typeof start>>

  it('tells two edits in the same millisecond apart', async () => {
    const page = await start()
    vi.spyOn(Date, 'now').mockReturnValue(at(page, page.id)!.modified)
    const elsewhere = await visit()
    await interrupted(page, () => page.book.edit(page.id, 'Written here'))
    elsewhere.book.edit(page.id, 'Written there')
    await elsewhere.book.flush()
    await reopen()
    const again = await visit()
    expect(at(again, page.id)!.text).toBe('Written there')
    expect(copies(again).map((n) => n.text)).toEqual(['Written here'])
  })
  it('puts a new name and a mark on the words of another tab', async () => {
    const { page, again } = await beside(
      ({ book, id }) => {
        book.rename(
          book.state().notes.find((n) => n.id === id)!,
          'Postcard',
        )
        book.favorite(book.state().notes.find((n) => n.id === id)!)
      },
      ({ book }, id) => book.edit(id, 'Written there'),
    )
    expect(at(again, page.id)).toMatchObject({
      path: 'Postcard.md',
      favorite: true,
      text: 'Written there',
    })
    expect(copies(again)).toEqual([])
    expect(records()).toEqual([])
  })
  it('keeps the mark of another tab beside the words written here', async () => {
    const { page, again } = await beside(
      ({ book, id }) => book.edit(id, 'Written here'),
      (elsewhere, id) => {
        tick()
        elsewhere.book.favorite(at(elsewhere, id)!)
      },
    )
    expect(at(again, page.id)).toMatchObject({ favorite: true, text: 'Written here' })
    expect(copies(again)).toEqual([])
  })
  it('does not take a note out of the trash that another tab threw away again', async () => {
    const page = await start()
    page.book.trash(at(page, page.id)!)
    await page.book.flush()
    const elsewhere = await visit()
    await interrupted(page, () => page.book.restore(at(page, page.id)!))
    tick()
    elsewhere.book.restore(at(elsewhere, page.id)!)
    elsewhere.book.trash(at(elsewhere, page.id)!)
    await elsewhere.book.flush()
    await reopen()
    expect(at(await visit(), page.id)!.trashed).toBe(at(elsewhere, page.id)!.trashed)
    expect(records()).toEqual([])
  })
  it('keeps the words apart when another tab threw their note away', async () => {
    const { page, again } = await beside(
      ({ book, id }) => book.edit(id, 'Written here'),
      (elsewhere, id) => elsewhere.book.trash(at(elsewhere, id)!),
    )
    expect(at(again, page.id)!.trashed).toBeTruthy()
    expect(copies(again).map((n) => [n.text, n.trashed])).toEqual([['Written here', undefined]])
  })
  it('restores a note thrown away on a save that was never heard of', async () => {
    const page = await start()
    const { book, id } = page
    const other = book.create('', 'Other', 'Open')
    await book.flush()
    await unheard(
      page,
      () => book.trash(at(page, id)!),
      () => book.restore(at(page, id)!, false),
    )
    const next = await reopen()
    expect(next.book.state().active).toBe(other)
    expect(notes(await visit())).toEqual(notes(page))
    expect(at(await visit(), id)!.trashed).toBeUndefined()
  })
  it('goes on from the older version when the save on its way never landed', async () => {
    const page = await start()
    let refuse = () => {}
    const commit = vi
      .spyOn(storage, 'commit')
      .mockImplementation(() => new Promise((_, no) => (refuse = () => no(full()))))
    page.book.edit(page.id, 'Saved words and')
    await vi.waitFor(() => expect(commit).toHaveBeenCalled())
    page.book.edit(page.id, 'Saved words and more')
    page.late.hold()
    expect(records()[0][2]).toHaveLength(2)
    commit.mockRejectedValue(full())
    refuse()
    await page.book.flush()
    expect(page.book.savedVersions(page.id).map((n) => n?.text)).toEqual(['Saved words'])
    commit.mockRestore()
    await reopen()
    const again = await visit()
    expect(at(again, page.id)!.text).toBe('Saved words and more')
    expect(copies(again)).toEqual([])
  })
})

describe('reading a record more than once', () => {
  it('leaves what was written since alone', async () => {
    const page = await start()
    await interrupted(page, () => page.book.edit(page.id, 'Last words'))
    const commit = vi.spyOn(storage, 'commit').mockRejectedValue(full())
    const next = await reopen()
    next.book.edit(page.id, 'Last words and more')
    await next.late.recover()
    expect(at(next, page.id)!.text).toBe('Last words and more')
    expect(copies(next)).toEqual([])
    await next.book.flush()
    expect(records()).toHaveLength(1)
    commit.mockRestore()
    await next.book.retrySave()
    expect(records()).toEqual([])
  })
  it('keeps the record of an edit that the notebook turns away', async () => {
    const page = await start()
    await interrupted(page, () => page.book.edit(page.id, 'Last words'))
    const [record] = records()
    leave([[record[0], { ...(record[1] as Note), text: 'x'.repeat(2097153) }, ...record.slice(2)]])
    const before = shelf.get(KEY)
    const next = await reopen()
    expect(at(next, page.id)!.text).toBe('Saved words')
    expect(next.book.state().warning).toContain('Edit rejected')
    expect(shelf.get(KEY)).toBe(before)
  })
})

it('gives the room of any shortened note to a longer one', async () => {
  const page = await start()
  const { book, id } = page
  const other = book.create('', 'Other', '1')
  const open = book.create('', 'Open', '2')
  await book.flush()
  await interrupted(page, () => {
    book.edit(id, 'x'.repeat(9000))
    for (const n of [other, open]) book.edit(n, 'Early')
  })
  quota = shelf.get(KEY)!.length + 300
  await interrupted(page, () => {
    book.edit(id, 'x'.repeat(4000))
    book.edit(other, 'y'.repeat(2000))
    book.edit(open, 'z'.repeat(2500))
  })
  const lengths = records().map((r) => (r[1] as Note).text.length)
  expect(lengths.sort((a, b) => a - b)).toEqual([2000, 2500, 4000])
})
