import { describe, expect, it, vi } from 'vitest'
import { Notebook } from '../src/core/store'
import { storage } from '../src/core/db'
import { equivalent, merge, validate, type Manifest, type FileInfo } from '../src/sync/merge'
import { availablePath, MAX_FILES, MAX_NOTE_BYTES } from '../src/core/paths'

const start = async () => {
  const a = await Notebook.open()
  await a.createVault('Isolated ' + crypto.randomUUID())
  const id = a.create('Research', 'Fieldwork', 'Original')
  const other = a.create('', 'Calendar', 'Sunday')
  await a.flush()
  const b = await Notebook.open()
  expect(a.state().vault.id).toBe(b.state().vault.id)
  return { a, b, id, other }
}
describe('save recovery', () => {
  it('can retry a failed write without losing the edit', async () => {
    const { a, id } = await start()
    const commit = vi
      .spyOn(storage, 'commit')
      .mockRejectedValueOnce(new DOMException('Full', 'QuotaExceededError'))
    a.edit(id, 'Preserve this line')
    await a.flush()
    expect(a.state().error).toMatch(/Storage is full/)
    expect(a.availableForSync()).toBe(false)
    expect(await a.prepareClose()).toBe(false)
    expect(at(a, id).text).toBe('Preserve this line')
    commit.mockRestore()
    await a.retrySave()
    expect(a.state().error).toBeUndefined()
    expect(at(await Notebook.open(), id).text).toBe('Preserve this line')
  })
  it('persists the last edit before allowing the desktop app to exit', async () => {
    const { a, id } = await start()
    a.edit(id, 'Final thought')
    expect(await a.prepareClose()).toBe(true)
    expect(at(await Notebook.open(), id).text).toBe('Final thought')
  })
  it('never signals success for an oversize edit', async () => {
    const { a, id } = await start()
    const { rev } = a.state()
    a.edit(id, '🌟'.repeat(MAX_NOTE_BYTES / 4 + 1))
    expect(a.state().rev).toBe(rev + 1)
    expect(a.state().warning).toContain('Edit rejected')
    expect(at(a, id).text).toBe('Original')
    a.edit(id, 'Another line')
    await a.flush()
    expect(at(await Notebook.open(), id).text).toBe('Another line')
  })
  it('tells an empty title from one with a slash, and keeps the old name', async () => {
    const { a, id } = await start()
    const { path } = at(a, id)
    expect(() => a.rename(at(a, id), '  ')).toThrow('A note needs a title.')
    expect(() => a.rename(at(a, id), 'Field/work')).toThrow('Titles can’t contain a slash.')
    expect(at(a, id).path).toBe(path)
  })
})

function alive(book: Notebook) {
  return book.state().notes.filter((n) => !n.trashed)
}
function at(book: Notebook, id: string) {
  return book.state().notes.find((n) => n.id === id)!
}
async function reload(a: Notebook, b: Notebook) {
  await Promise.all([a.flush(), b.flush()])
  await Promise.all([a.catchUp(), b.catchUp()])
  expect(a.state().error).toBeUndefined()
  expect(b.state().error).toBeUndefined()
  const c = await Notebook.open()
  const ids = (book: Notebook) =>
    book
      .state()
      .notes.map((n) => [n.id, n.path, n.text, n.trashed])
      .sort()
  expect(ids(a)).toEqual(ids(c))
  expect(ids(b)).toEqual(ids(c))
  return c
}

describe('editing from two windows without BroadcastChannel', () => {
  it('preserves independent edits without echoing remote selections', async () => {
    const { a, b, id, other } = await start()
    a.select(id)
    b.select(other)
    a.edit(id, 'Collected')
    b.edit(other, 'Monday')
    const c = await reload(a, b)
    expect(alive(c)).toHaveLength(2)
    expect(at(c, id).text).toBe('Collected')
    expect(at(c, other).text).toBe('Monday')
    expect(a.state().active).toBe(id)
    expect(b.state().active).toBe(other)
  })
  it('keeps unsynced text on both sides when editing simultaneously', async () => {
    const { a, b, id } = await start()
    a.select(id)
    b.select(id)
    await Promise.all([a.flush(), b.flush()])
    a.edit(id, 'A1')
    b.edit(id, 'B1')
    a.edit(id, 'A2')
    b.edit(id, 'B2')
    const c = await reload(a, b)
    expect(alive(c)).toHaveLength(3)
    expect(alive(c).some((n) => n.path.includes('(local copy)'))).toBe(true)
    expect(alive(c).map((n) => n.text)).toEqual(expect.arrayContaining(['A2', 'B2']))
    expect(at(a, a.state().active!).text).toBe('A2')
    expect(at(b, b.state().active!).text).toBe('B2')
    expect([a.state().warning, b.state().warning].some(Boolean)).toBe(true)
  })
  it('merges different kinds of edits and combines new folders', async () => {
    const { a, b, id } = await start()
    a.cover(at(a, id), 'ink', 64)
    b.edit(id, 'Details')
    await Promise.all([a.addFolder('France'), b.addFolder('Greece')])
    const c = await reload(a, b)
    expect(at(c, id)).toMatchObject({ cover: 'ink', coverY: 64, text: 'Details' })
    expect(c.state().vault.folders.sort()).toEqual(['France', 'Greece'])
  })
  it('never sends data to a disconnected endpoint after a stale edit', async () => {
    const { a, b, id } = await start()
    await a.configureSync({ mode: 'self', origin: 'https://test.invalid', id: crypto.randomUUID() })
    await b.catchUp()
    expect(b.state().vault.connection).toBeDefined()
    await a.configureSync()
    b.edit(id, 'Private again')
    b.setDefaultFolder('Personal')
    const c = await reload(a, b)
    expect(c.state().vault.connection).toBeUndefined()
    expect(c.state().vault.defaultFolder).toBe('Personal')
    expect(at(c, id).text).toBe('Private again')
  })
  it('handles two new notes sharing a case-insensitive filename', async () => {
    const { a, b } = await start()
    a.create('Ideas', 'Proposal', 'One')
    b.create('Ideas', 'proposal', 'Two')
    const c = await reload(a, b)
    const created = alive(c).filter((n) => n.path.startsWith('Ideas/'))
    expect(created).toHaveLength(2)
    expect(new Set(created.map((n) => n.path.toLowerCase())).size).toBe(2)
    expect(created.map((n) => n.text).sort()).toEqual(['One', 'Two'])
  })
  it('honors deletion until a genuinely changed note arrives', async () => {
    const { a, b, id, other } = await start()
    a.trash(at(a, id))
    a.trash(at(a, other))
    await a.flush()
    b.edit(other, 'Keep this!')
    const c = await reload(a, b)
    expect(at(c, id).trashed).toBeTruthy()
    expect(at(c, other).trashed).toBeUndefined()
    expect(at(c, other).text).toBe('Keep this!')
    await c.purge(at(c, id))
    await b.catchUp()
    expect(at(b, id)).toBeUndefined()
  })
  it('does not replace revisions or rewrite storage every time a window checks', async () => {
    const { a, b, id } = await start()
    a.edit(id, 'second', true)
    await a.flush()
    a.edit(id, 'third', true)
    await a.flush()
    const before = await storage.shelf(a.state().vault.id)
    for (let i = 0; i < 4; i++) {
      await a.catchUp()
      await b.catchUp()
    }
    expect((await storage.shelf(a.state().vault.id))?.generation).toBe(before?.generation)
    expect(at(b, id).text).toBe('third')
    expect((await storage.history(id)).map((v) => v.text)).toEqual(
      expect.arrayContaining(['Original', 'second']),
    )
  })
})

const manifest = (...files: FileInfo[]): Manifest => ({ schema: 1, files })
function item(key: string, patch: Partial<FileInfo> = {}): FileInfo {
  return { path: 'Log/Note.md', hash: key.repeat(64), modified: 12, size: 24, ...patch }
}
const empty = manifest(),
  a = item('a'),
  b = item('b'),
  c = item('c')
describe('three-way device sync', () => {
  it('always keeps a divergent text on each device, regardless of timestamp', () => {
    const local = item('b', { modified: 1 }),
      server = item('c', { modified: 9999 })
    const state = merge(manifest(a), manifest(local), manifest(server))
    expect(state.conflicts.get('log/note.md')).toBe('Log/Note (conflict bbbbbbb).md')
    expect(state.data.files.map((f) => f.hash).sort()).toEqual([local.hash, server.hash])
    expect(equivalent(state.data, merge(state.data, state.data, state.data).data)).toBe(true)
  })
  it('keeps the edited body on a deletion conflict, otherwise propagates deletions', () => {
    expect(merge(manifest(a), empty, manifest(c)).data).toEqual(manifest(c))
    expect(merge(manifest(a), manifest(c), empty).data).toEqual(manifest(c))
    expect(merge(manifest(a), manifest(a), empty).data).toEqual(empty)
    expect(merge(manifest(a), empty, manifest(a)).data).toEqual(empty)
  })
  it('merges a change to the text with changes to the artwork and star', () => {
    const local = item('a', { favorite: true, cover: 'ink', coverY: 17 })
    expect(merge(manifest(a), manifest(local), manifest(b)).data.files[0]).toMatchObject({
      ...local,
      hash: b.hash,
    })
    expect(merge(manifest(a), manifest(b), manifest(local)).data.files[0]).toMatchObject({
      ...local,
      hash: b.hash,
    })
  })
  it('checks nested paths, removed entries, limits, and optional cover validation', () => {
    expect(() => validate(manifest(a, { ...a, path: 'log/NOTE.md' }))).toThrow()
    expect(() => validate(manifest(a, { ...a, path: 'Log/Note.md/Archive.tex' }))).toThrow()
    expect(() => validate(manifest({ ...a, path: 'node_modules/script.md' }))).toThrow()
    expect(() => validate(manifest({ ...a, path: '../Archive.md' }))).toThrow()
    expect(() => validate(manifest({ ...a, hash: 'invalid' }))).toThrow()
    expect(() => validate(manifest({ ...a, size: MAX_NOTE_BYTES + 1 }))).toThrow()
    expect(() => validate(manifest(...Array(MAX_FILES + 1).fill(a)))).toThrow()
    expect(
      validate(manifest({ ...a, cover: 'https://invalid.test/message', coverY: 531 })),
    ).toEqual(manifest(a))
    expect(availablePath('Log', 'Note', [a.path])).toBe('Log/Note 2.md')
  })
})
