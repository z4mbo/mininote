import { describe, expect, it, vi } from 'vitest'
import { openDB } from 'idb'
import { positions, lineAt } from '../src/latex/coordinates'
import {
  diagnostic,
  installed,
  prepareEngine,
  removeEngine,
  validPDF,
  downloadSize,
} from '../src/latex/engine'
import runtime from '../src/latex/runtime.json'
import { beginArticle } from '../src/core/templates'

describe('LaTeX source and print', () => {
  it('finds only glyphs from the current input and respects page boundaries', () => {
    const marks = positions(
      [
        'SyncTeX Version:1',
        'Input:1:/document.tex',
        'Input:2:/texlive/another.sty',
        'Magnification:1000',
        'Unit:1',
        'X Offset:0',
        'Y Offset:0',
        'Content:',
        '{1',
        '(1,11:16100000,10201010:400000,33849,1',
        'x1,11:16100000,10201010',
        'x2,12:16555555,10201010',
        'x1,14:17100000,=',
        '}1',
        '{2',
        'x1,21,3:16100000,10201010',
        '}2',
      ].join('\n'),
    )
    expect(marks.size).toBe(2)
    expect(marks.get(1)).toHaveLength(2)
    expect(marks.get(1)![0].x).toBeCloseTo(244.75, 0)
    expect(lineAt(marks.get(1)!, 245, 152)?.line).toBe(11)
    expect(lineAt(marks.get(1)!, 260, 152)?.line).toBe(14)
    expect(lineAt(marks.get(2)!, 245, 152)?.line).toBe(21)
    expect(lineAt(marks.get(1)!, 0, 0)).toBeUndefined()
    expect(positions('garbage').size).toBe(0)
  })
  it('reports the line and package when available and keeps error logs bounded', () => {
    expect(diagnostic('/document.tex:12: Undefined control sequence.\nl.12 ...', '')).toMatchObject(
      { line: 12, message: 'Undefined control sequence.' },
    )
    expect(
      diagnostic(
        '! LaTeX Error: File ' + String.fromCharCode(96) + "extra.sty' not found.\nl.18 x",
        '',
      ).message,
    ).toContain('unavailable')
    expect(diagnostic('x'.repeat(8000), 'Typesetting failed').details?.length).toBeLessThanOrEqual(
      5000,
    )
  })
  it('escapes filenames in a fresh document and refuses malformed data', () => {
    const article = beginArticle('R&D #1 at 60%')
    expect(article).toContain(String.raw`\title{R\&D \#1 at 60\%}`)
    expect(validPDF(new TextEncoder().encode('%PDF-1.6\nbody').buffer)).toBe(true)
    expect(validPDF(new TextEncoder().encode('not a document\n').buffer)).toBe(false)
    expect(validPDF('fake')).toBe(false)
  })
  it('requires explicit network consent and checks cached files before use', async () => {
    expect(downloadSize).toBe(55090945)
    const fetcher = vi.fn(() => {
      throw Error('Network is not allowed.')
    })
    vi.stubGlobal('fetch', fetcher)
    try {
      const signal = new AbortController().signal
      expect(await installed()).toBe(false)
      await expect(prepareEngine(false, signal, () => {})).rejects.toThrow('downloaded')
      const db = await openDB('mininote-typesetting', 1)
      const tx = db.transaction('runtime', 'readwrite')
      for (const path of Object.keys(runtime.files))
        await tx.store.put(new Uint8Array(8).buffer, runtime.release + '/' + path)
      await tx.done
      db.close()
      expect(await installed()).toBe(true)
      await expect(prepareEngine(false, signal, () => {})).rejects.toThrow('checksum')
      expect(fetcher).not.toHaveBeenCalled()
      await removeEngine()
      expect(await installed()).toBe(false)
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
