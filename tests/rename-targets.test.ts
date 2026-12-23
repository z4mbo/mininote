import { describe, expect, it } from 'vitest'
import { linkIndex, references, renamedReferences } from '../src/core/links'
import { makeNote, type Note } from '../src/core/model'
import { Notebook } from '../src/core/store'

const note = makeNote
function rename(notes: Note[], moved: Note, path: string) {
  const changes = renamedReferences(notes, moved, path)
  return notes.map((n) => ({
    ...n,
    path: n.id === moved.id ? path : n.path,
    text: changes.get(n.id) ?? n.text,
  }))
}
// The ids a note's links lead to. How a link is spelled is left to the rewrite.
function destinations(notes: Note[], id: string) {
  const source = notes.find((n) => n.id === id)!
  const resolve = linkIndex(notes)
  return references(source.text).map((r) => resolve(r.value, source.path, r.kind)?.id)
}

describe('renaming a note onto a name other links use', () => {
  it.each([
    [
      'a neighbor shadows a unique name',
      'Food/Pasta.md',
      'Lemon',
      'Garden/Lemon.md',
      'Food/Zest.md',
      'Food/Lemon.md',
    ],
    [
      'a unique name becomes ambiguous',
      'Log/Day.md',
      'Lemon',
      'Garden/Lemon.md',
      'Food/Zest.md',
      'Food/Lemon.md',
    ],
    [
      'a root note takes over a unique name',
      'Food/Pasta.md',
      'Lemon',
      'Garden/Lemon.md',
      'Zest.md',
      'Lemon.md',
    ],
    [
      'a neighbor shadows a root note',
      'Food/Pasta.md',
      'Lemon',
      'Lemon.md',
      'Food/Zest.md',
      'Food/Lemon.md',
    ],
    [
      'a nested folder shadows a root path',
      'Food/Pasta.md',
      'Garden/Lemon',
      'Garden/Lemon.md',
      'Food/Zest.md',
      'Food/Garden/Lemon.md',
    ],
    [
      'a note takes the name of a TeX file',
      'Log/Day.md',
      'Draft',
      'Papers/Draft.tex',
      'Food/Zest.md',
      'Food/Draft.md',
    ],
    [
      'a TeX file takes the name of a note',
      'Log/Day.md',
      'Lemon',
      'Garden/Lemon.md',
      'Food/Zest.tex',
      'Food/Lemon.tex',
    ],
    [
      'the shared name needs URL encoding',
      'Food/Pasta.md',
      'Lemon %231',
      'Garden/Lemon #1.md',
      'Food/Zest.md',
      'Food/Lemon #1.md',
    ],
  ])('keeps the target when %s', (_, from, link, to, old, next) => {
    const source = note(from, `[[${link}]]`)
    const target = note(to)
    const moved = note(old)
    const notes = [source, target, moved]
    expect(destinations(notes, source.id)).toEqual([target.id])
    // Without a rewrite, this rename really does change where the link leads.
    const untouched = notes.map((n) => (n === moved ? { ...n, path: next } : n))
    expect(destinations(untouched, source.id)).not.toEqual([target.id])

    expect(destinations(rename(notes, moved, next), source.id)).toEqual([target.id])
  })

  it('changes only the affected targets in mixed Markdown', () => {
    const page = (lemon: string) =>
      [
        `# [[${lemon}#Peel|Lemon]] pasta`,
        '',
        `Grate [[${lemon}#Peel|the rind]] from [[${lemon}.md]]. ![[Lemon.png]] \\[[Lemon]]`,
        '[[Lime]] [[#Method]] [juice](../Garden/Lemon.md#Juice "fresh") [web](https://a.test/Lemon.md)',
        '',
        '| Note | Use |',
        '| --- | --- |',
        `| [[${lemon}\\|Zest]] | a \\| b |`,
        '',
        '\x60[[Lemon]]\x60',
        '~~~',
        '[[Lemon]]',
        '~~~',
      ].join('\r\n')
    const pasta = note('Food/Pasta.md', page('Lemon'))
    const lemon = note('Garden/Lemon.md')
    const zest = note('Food/Zest.md')
    const notes = [pasta, lemon, zest]
    const before = destinations(notes, pasta.id)
    expect(before.filter((id) => id === lemon.id)).toHaveLength(5)

    const after = rename(notes, zest, 'Food/Lemon.md')
    expect(destinations(after, pasta.id)).toEqual(before)
    const spelling = /\[\[([^#\]]+)#Peel/.exec(after[0].text)![1]
    expect(after[0].text).toBe(page(spelling))
  })

  it('leaves links alone when their target is unaffected or was never resolved', () => {
    const lemon = note('Garden/Lemon.md')
    const zest = note('Food/Zest.md')
    const notes = [
      lemon,
      zest,
      note('Garden/Beds.md', '[[Lemon]]'),
      note('Food/Pasta.md', '[[Garden/Lemon]] [[/Garden/Lemon]] [[../Garden/Lemon]] [[Lime]]'),
      note('Log/Day.md', '[a](../Garden/Lemon.md) [b](Lemon.md) \x60[[Lemon]]\x60'),
    ]
    expect(renamedReferences(notes, zest, 'Food/Lemon.md').size).toBe(0)
    // An unresolved link may gain a target. It has no earlier one to protect.
    const day = note('Log/Day.md', '[[Lemon]]')
    expect(renamedReferences([day, zest], zest, 'Food/Lemon.md').size).toBe(0)
    const other = note('Food/Lemon.md')
    expect(renamedReferences([day, lemon, other], other, 'Food/Zest.md').size).toBe(0)
  })
})

describe('renaming in a notebook', () => {
  const start = async () => {
    const book = await Notebook.open()
    await book.createVault('Targets ' + crypto.randomUUID())
    const lemon = book.create('Garden', 'Lemon')
    const zest = book.create('Food', 'Zest')
    const pasta = book.create('Food', 'Pasta', '[[Lemon#Peel|rind]]')
    const day = book.create('Log', 'Day', '[[Lemon]]')
    await book.flush()
    return { book, lemon, zest, pasta, day }
  }
  const at = (book: Notebook, id: string) => book.state().notes.find((n) => n.id === id)!

  it('keeps and saves the targets when a colliding rename is reversed before the flush', async () => {
    const { book, lemon, zest, pasta, day } = await start()
    const leads = (b: Notebook) => [pasta, day].map((id) => destinations(b.state().notes, id))
    expect(leads(book)).toEqual([[lemon], [lemon]])
    book.rename(at(book, zest), 'Lemon')
    const collided = leads(book)
    book.rename(at(book, zest), 'Zest')
    await book.flush()

    const saved = await Notebook.open()
    expect(at(saved, zest).path).toBe('Food/Zest.md')
    expect({ collided, saved: leads(saved) }).toEqual({
      collided: [[lemon], [lemon]],
      saved: [[lemon], [lemon]],
    })
  })

  it('rewrites nothing when link updates are off', async () => {
    const { book, zest, pasta, day } = await start()
    book.setLinkUpdates(false)
    book.rename(at(book, zest), 'Lemon')
    await book.flush()

    const saved = await Notebook.open()
    expect(at(saved, zest).path).toBe('Food/Lemon.md')
    expect(at(saved, pasta).text).toBe('[[Lemon#Peel|rind]]')
    expect(at(saved, day).text).toBe('[[Lemon]]')
  })
})
