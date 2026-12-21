import { describe, it, expect } from 'vitest'
import { compare, revised, correctionMarks } from '../src/ai/corrections'
import { protect, restore } from '../src/ai/shield'
import { modelText } from '../src/ai/evidence'
import { asRevision } from '../src/ai/passage'

describe('reviewing a correction', () => {
  it('can change only a single occurrence even with repeated words', () => {
    const draft = compare('We was here. They was there.', 'We were here. They were there.')
    expect(draft.changes).toHaveLength(2)
    expect(revised(draft, new Set([0]))).toBe('We was here. They were there.')
    expect(revised(draft, new Set([1]))).toBe('We were here. They was there.')
    expect(revised(draft, new Set([0, 1]))).toBe(draft.original)
  })
  it('maps the original offset of a repeated word after a CRLF selection', () => {
    const intro = 'It was fine.\r\n'
    const body = '  She was present.\r\nThey was too.  '
    const draft = compare(body, 'She was present.\nThey were too.')
    const source = intro + body + '\r\nLast.'
    const passage = { from: intro.length, to: intro.length + body.length }
    expect(correctionMarks(source, passage, draft)).toEqual([
      { title: 'was', occurrence: { index: 2, count: 3 } },
    ])
    expect(asRevision(source, passage, revised(draft, new Set()))).toBe(
      intro + '  She was present.\r\nThey were too.  \r\nLast.',
    )
  })
  it('replays punctuation, insertions, deletions, Unicode and repeated spaces losslessly', () => {
    const variants = [
      '',
      '',
      '水をください',
      '🌸',
      'a b c d',
      '\t\t',
      'Dov’è la stazione?',
      'a  b, C.',
      '\n\n',
      '*Tea* on the [[Bridge]]',
      'I am I am I am.',
    ]
    for (const a of variants)
      for (const b of variants) {
        const initial = 'Before ' + a + ' after.',
          final = 'Before ' + b + ' after!'
        const draft = compare(initial, final)
        expect(revised(draft, new Set())).toBe(final)
        expect(revised(draft, new Set(draft.changes.map((_, i) => i)))).toBe(initial)
      }
  })
  it('folds a large rewrite into one explicit review', () => {
    const p = compare('Small', 'Long. '.repeat(22500))
    expect(p.grouped).toBe(true)
    expect(revised(p, new Set([0]))).toBe('Small')
  })
})

describe('protected parts of a note', () => {
  const text = [
    '---  ',
    'private: vault-alias',
    '---',
    '',
    'There is a **quiet** place. [[Backroom/Schedule|this week]]',
    'Look at ![[Private.png]] and [a page](file:///Personal/Data.md).',
    '%%unpublished%% A bit of text. <!--private-appendix-->',
    '~~~js',
    'const secret = 99',
    '~~~',
    'An equation is $x+500$.',
    '[name]: /private/other.md',
    'Finally, a #privatetag',
  ].join('\r\n')
  it('retains the original syntax and newlines locally while sending prose only for grammar', () => {
    const shield = protect(text)
    expect(shield.text).toContain('There is a **quiet** place.')
    expect(shield.text).not.toMatch(/vault-alias|private|Backroom|Personal|secret|500|unpublished/i)
    expect(restore(shield.text, shield)).toBe(text)
    expect(restore(shield.text.replace('There is', 'There was'), shield)).toBe(
      text.replace('There is', 'There was'),
    )
    expect(protect('~~~\nhello\n~~~').prose).toBe(false)
  })
  it('rejects missing, extra, duplicated and reordered markers without partial restoration', () => {
    const s = protect('Love [[Pages]]. Visit [[Firenze]].')
    expect(s.values).toHaveLength(2)
    for (const attempt of [
      'Love pages.',
      s.text + s.text,
      s.text + '⟦M3⟧',
      'Visit ⟦M2⟧ before ⟦M1⟧.',
    ]) {
      expect(() => restore(attempt, s)).toThrow('protected marker')
    }
    const original = '⟦M1⟧ Hello [[Private]].'
    const colliding = protect(original)
    expect(restore(colliding.text, colliding)).toBe(original)
  })
  it('omits hidden material and link destinations from ordinary questions and study requests', () => {
    const safe = modelText(text)
    expect(safe).not.toMatch(
      /vault-alias|private-appendix|Backroom|Personal|unpublished|other.md|Private.png/i,
    )
    expect(safe).toContain('this week')
    expect(safe).toContain('a page')
    expect(safe).toContain('**quiet**')
  })
  it('keeps comments and file inclusions local for grammar on TeX', () => {
    const tex = 'Write a paper. %private\n\\input{HiddenFile.tex}\nA second sentence.'
    const s = protect(tex, true)
    expect(s.text).not.toMatch(/private|HiddenFile/)
    expect(modelText(tex, true)).not.toMatch(/private|HiddenFile/)
    expect(restore(s.text, s)).toBe(tex)
  })
})
