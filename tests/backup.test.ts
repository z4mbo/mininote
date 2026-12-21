import { describe, expect, it } from 'vitest'
import { zipSync, strToU8 } from 'fflate'
import { makeArchive, restoreArchive } from '../src/core/backup'
import { metaPath } from '../src/core/archive'
import { linkedImages } from '../src/core/assets'
import { storage } from '../src/core/db'
import { saveCover } from '../src/core/covers'
import { makeNote } from '../src/core/model'
import { Notebook } from '../src/core/store'
import { unpack } from '../src/core/zip'
import { cardId, deckText, progressId, schedule } from '../src/study/decks'

const data = (s: string) => strToU8(s)
const file = (bytes: Uint8Array) => new File([new Uint8Array(bytes)], 'My vault.zip')
const webp = new Uint8Array(
  Buffer.from('UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA', 'base64'),
)
const card = { question: 'One?', answer: 'Uno' }
const quiz = deckText({ kind: 'flashcards', cards: [card] })
const plain = '\ufeff# 数学\r\n\r\n$1+1$\r\n'
describe('portable vault archives', () => {
  it('restores personal data with fresh identities and no server credentials or historical copies', async () => {
    const book = await Notebook.open()
    await book.createVault('Kitchen')
    const pic = await saveCover(new Blob([webp], { type: 'image/webp' }))
    const deck = makeNote('Study/Italian.md', quiz, { favorite: true, cover: pic, coverY: 31 })
    const note = makeNote('Science/Physics.md', plain, {
      cover: 'dusk',
      disk: { path: 'previous.md', text: 'former version' },
    })
    book.addNotes([
      deck,
      note,
      makeNote('Templates/Lunch.md', '{{recipe}}'),
      makeNote('Paper.tex', '\\begin{document}Hello'),
      makeNote('Deleted.md', 'secret text', { trashed: 1 }),
    ])
    book.setDefaultFolder('Science')
    const daily = { folder: 'Diario', template: 'daily-journal', cover: false }
    book.setDaily(daily)
    const score = schedule(undefined, 'good')
    const id = book.state().vault.id
    await storage.set('study:' + id, {
      [progressId(deck.id, card)]: score,
      unknown: 'private note',
    })
    await storage.set('key:example', 'fake access key')
    await book.configureSync({ id: 'example', origin: 'https://private.example', mode: 'self' })
    await book.flush()
    const bytes = await makeArchive(book)
    const files = unpack(bytes)
    const all = Object.values(files)
      .map((b) => new TextDecoder().decode(b))
      .join('')
    expect(all).not.toMatch(
      /fake access key|private note|private.example|previous.md|secret text|former version/,
    )
    expect(all).not.toContain(deck.id)
    expect(all).not.toContain(id)
    expect(files[note.path]).toEqual(data(plain))
    expect(Object.keys(files)).toHaveLength(6)
    expect(await book.restoreVault(file(bytes))).toBe(4)
    const { vault, notes } = book.state()
    expect(vault.id).not.toBe(id)
    expect(vault).toMatchObject({
      name: 'My vault · restored',
      kind: 'browser',
      defaultFolder: 'Science',
      daily,
    })
    expect(vault.connection).toBeUndefined()
    const restored = notes.find((n) => n.path === deck.path)!
    expect(restored).toMatchObject({
      text: deck.text,
      modified: deck.modified,
      cover: pic,
      coverY: 31,
      favorite: true,
    })
    expect(restored.id).not.toBe(deck.id)
    expect(vault.selected).toBe(restored.id)
    expect(restored.reviews).toEqual({
      [cardId(card)]: score,
    })
    expect(notes.find((n) => n.path === note.path)).toMatchObject({ text: plain, cover: 'dusk' })
    expect(notes.every((n) => !n.disk && !n.trashed)).toBe(true)
    expect(notes.find((n) => n.path === 'Templates/Lunch.md')?.text).toBe('{{recipe}}')
    expect((await storage.shelf(id))?.notes).toHaveLength(5)
    files[deck.path] = data(quiz.replace('Uno', 'One'))
    const edited = await restoreArchive(file(zipSync(files)))
    expect(edited.notes.find((n) => n.path === deck.path)?.reviews).toBeUndefined()
  })
  it('handles a plain Obsidian ZIP and only retains referenced images', async () => {
    const book = await Notebook.open()
    const zip = zipSync({
      'Notes/One.md': data('![[B.webp|300]]\n\n![Photo](../Pics/A%20A.webp)\n\n`![[C.webp]]`'),
      'Pics/A A.webp': webp,
      'Pics/B.webp': webp,
      'Pics/C.webp': webp,
      '.obsidian/local.md': data('ignored'),
      '.git/test.md': data('ignored'),
      'node_modules/a.md': data('ignore'),
    })
    await book.restoreVault(file(zip))
    expect(book.state().notes).toHaveLength(1)
    expect(book.state().vault.assets?.sort()).toEqual(['Pics/A A.webp', 'Pics/B.webp'])
    const image = await book.picture('B.webp', 'Notes/One.md')
    expect(image?.type).toBe('image/webp')
    expect(new Uint8Array(await image!.arrayBuffer())).toEqual(webp)
    const exported = unpack(await makeArchive(book))
    expect(exported['Pics/B.webp']).toEqual(webp)
    expect(exported['Pics/C.webp']).toBeUndefined()
    expect(
      linkedImages(['Pics/A.webp', 'Reference/A.webp'], [makeNote('Note.md', '![[A.webp]]')]),
    ).toEqual([])
  })
  it('rejects invalid data before creating a vault', async () => {
    const book = await Notebook.open()
    const start = book.state().vault.id
    const count = (await storage.vaults()).length
    const samples: Record<string, Uint8Array>[] = [
      { 'One.md': data('a\0b') },
      { 'One.md': new Uint8Array([0xff, 0xff]) },
      { 'One.md': data('![[bad.png]]'), 'bad.png': data('<img>') },
      {
        'One.md': data(''),
        [metaPath]: data(JSON.stringify({ format: 1, folders: ['../Unsafe'], notes: [] })),
      },
      {
        'One.md': data(''),
        [metaPath]: data(
          JSON.stringify({
            format: 1,
            folders: [],
            notes: [{ path: 'One.md', cover: 'pic-' + 'a'.repeat(64) }],
          }),
        ),
      },
    ]
    for (const entry of samples) {
      await expect(book.restoreVault(file(zipSync(entry)))).rejects.toThrow()
      expect(book.state().vault.id).toBe(start)
      expect(await storage.vaults()).toHaveLength(count)
    }
  })
  it('accepts only portable fields from untrusted metadata', async () => {
    const extra = {
      id: 'attacker',
      nativePath: 'spoof',
      kind: 'desktop',
      connection: { origin: 'https://example.com' },
      trashed: 1,
      disk: { path: 'x' },
    }
    const meta = {
      format: 1,
      folders: ['Studies'],
      ...extra,
      notes: [{ path: 'One.md', ...extra, coverY: 130, favorite: 1, modified: Infinity }],
    }
    const result = await restoreArchive(
      file(zipSync({ 'One.md': data('Hi'), [metaPath]: data(JSON.stringify(meta)) })),
    )
    expect(result.vault.kind).toBe('browser')
    expect(result.vault.connection).toBeUndefined()
    expect(result.vault.nativePath).toBeUndefined()
    expect(result.notes[0].id).not.toBe('attacker')
    expect(Object.keys(result.notes[0]).sort()).toEqual(['id', 'modified', 'path', 'text'])
  })
  it('detects damaged stored files, encrypted archives and empty backups', () => {
    const bytes = zipSync({ 'Notes.md': data('One') }, { level: 0 })
    bytes[30 + 'Notes.md'.length] ^= 8
    expect(() => unpack(bytes)).toThrow(/integrity/)
    expect(() => unpack(bytes.slice(0, -2))).toThrow()
    bytes[30 + 'Notes.md'.length + 3 + 8] |= 1
    expect(() => unpack(bytes)).toThrow(/Decrypt/)
    expect(() => unpack(zipSync({ 'Other.pdf': data('x') }))).toThrow(/no Markdown/)
  })
  it.each([
    '../Outside.md',
    'X/../../Copy.md',
    '/Absolute.md',
    'folder\\file.md',
    'C:/Folder/A.md',
    'aux.md',
  ])('refuses %s', (path) => {
    expect(() => unpack(zipSync({ [path]: data('body') }))).toThrow()
  })
  it('detects Unicode normalization and case collisions and oversized notes', () => {
    expect(() =>
      unpack(zipSync({ 'BOOKS/Été.md': data('A'), 'books/E\u0301té.MD': data('B') })),
    ).toThrow(/same name/)
    expect(() => unpack(zipSync({ 'One.md': new Uint8Array(2097153) }))).toThrow(/2 MB/)
  })
})
