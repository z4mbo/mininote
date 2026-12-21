import { describe, expect, it } from 'vitest'
import {
  entryText,
  dailyPlan,
  dailyPreferences,
  dayIndex,
  dayKey,
  monthGrid,
  readDay,
  sameDaily,
  shiftDay,
} from '../src/core/days'
import { makeNote, type Vault } from '../src/core/model'
import { merge, validate, type Manifest } from '../src/sync/merge'

const vault: Vault = { name: 'Mine', id: 'one', kind: 'browser', folders: [] }
const date = new Date(2026, 3, 4, 10, 5)
const daily = { folder: 'Life/Days', template: 'Templates/Journal.md', cover: true }
const base: Manifest = { schema: 1, files: [] }
describe('calendar and daily entries', () => {
  it('round-trips local days across month, leap and daylight saving boundaries', () => {
    for (const key of ['2024-02-29', '2026-03-29', '2026-10-25', '2027-01-01', '2026-12-31']) {
      const point = readDay(key)!
      expect(dayKey(point)).toBe(key)
      expect(dayKey(shiftDay(shiftDay(point, -1), 1))).toBe(key)
      const grid = monthGrid(point)
      expect(grid[0].getDay()).toBe(1)
      expect(grid.at(-1)?.getDay()).toBe(0)
      expect(new Set(grid.map(dayKey)).size).toBe(grid.length)
      expect(grid.filter((x) => x.getMonth() === point.getMonth())).toHaveLength(
        new Date(point.getFullYear(), point.getMonth() + 1, 0).getDate(),
      )
    }
    for (const key of ['', '0000-01-01', '2026-02-29', '2026-2-12', '2026-04-31', '2026-42-02'])
      expect(readDay(key)).toBeUndefined()
    expect(dayKey(shiftDay(readDay('2024-01-31')!, 1, 'month'))).toBe('2024-02-29')
    expect(dayKey(shiftDay(readDay('2026-01-31')!, 1, 'month'))).toBe('2026-02-28')
  })
  it('keeps the dates stable even if an entry is edited later and excludes templates, code and trash', () => {
    const first = makeNote('Journal/2026-04-04.md', 'Body')
    const second = makeNote('Life/Today · 2026-04-04.md', 'Notes')
    const third = makeNote('Morning.md', '2026-04-04 · 13:15\n\nNice day.\n\n#journal')
    const ref = makeNote(
      'Meeting.md',
      '[[2026-04-04]] then [[Journal/2026-04-04|again]]\n\n~~~\n[[2026-04-05]]\n~~~',
    )
    const notes = [
      first,
      second,
      third,
      ref,
      makeNote('Templates/2026-04-04.md', 'xxx'),
      makeNote('Day/2026-04-04.md', '', { trashed: 1 }),
    ].map((n) => ({ ...n, modified: new Date(2026, 4, 11).getTime() }))
    const index = dayIndex(notes)
    expect(index.get('2026-04-04')?.entries.map((n) => n.id)).toEqual([
      first.id,
      second.id,
      third.id,
    ])
    expect(index.get('2026-04-04')?.mentions.map((n) => n.id)).toEqual([ref.id])
    expect(index.has('2026-04-05')).toBe(false)
    expect(index.get('2026-05-11')?.edits).toHaveLength(4)
  })
  it('uses custom templates, exact paths, missing fields, and a distinct default for the vault root', () => {
    const template = makeNote(daily.template, '{{date}} · {{time}}\n{{folder}} · {{year}}', {
      cover: 'lilies',
    })
    const plan = dailyPlan({ ...vault, daily }, [template], date)
    expect(plan.preset).toBe(template.id)
    expect(plan.create()).toMatchObject({
      cover: 'lilies',
      text: '2026-04-04 · 10:05\nLife/Days · 2026',
      path: 'Life/Days/2026-04-04.md',
    })
    const existing = plan.create()
    const another = makeNote('Private/2026-04-04.md', '')
    expect(dailyPlan({ ...vault, daily }, [another, existing, template], date).match).toBe(existing)
    expect(dailyPlan({ ...vault, daily }, [], date).missing).toBe(true)
    const field = dailyPlan({ ...vault, daily }, [{ ...template, text: '{{Mood}}' }], date)
    expect(field.fields).toEqual(['Mood'])
    expect(() => field.create()).toThrow()
    expect(
      dailyPlan(
        { ...vault, daily: { ...daily, folder: '', cover: false } },
        [template],
        date,
      ).create().path,
    ).toBe('2026-04-04.md')
  })
  it('previews the first written line and omits metadata, comments, code and image destinations', () => {
    const excerpt = entryText(
      '---\r\nsecret: value\r\n---\r\n2026-11-18 · 12:45\n\n## Today\n![Art](secret.jpg)\n- [ ] \n%%private note%%\n~~~\ncode\n~~~\n- [x] I read [[Reading/Snow|Snow Country]] by the [lake](http://example.test/). <!--comment-->',
    )
    expect(excerpt).toBe('I read Snow Country by the lake.')
    expect(entryText('---\nsecret: ' + 'z'.repeat(6500) + '\n---\nMy day')).toBe('')
    expect(entryText('## Today\n- [ ] \n#daily')).toBe('')
    const note = makeNote('Meetings/Today · 2026-04-04.md', 'Body')
    expect(dailyPlan(vault, [note], date).match).toBe(note)
  })
  it('validates daily options and merges them independently from changes to the regular default', () => {
    expect(dailyPreferences({ ...daily, template: 'daily-journal' }).folder).toBe('Life/Days')
    for (const invalid of [
      { folder: '../private' },
      { folder: 'Templates' },
      { template: '../other.md' },
      { template: 'Templates/.hidden.md' },
      { cover: '1' },
    ]) {
      expect(() => validate({ ...base, daily: { ...daily, ...invalid } as typeof daily })).toThrow()
    }
    const local = { ...base, defaultFolder: 'Projects' }
    const remote = { ...base, daily }
    const result = merge(base, local, remote).data
    expect(result).toMatchObject({ ...remote, defaultFolder: 'Projects' })
    expect(sameDaily(result.daily, { ...daily })).toBe(true)
    expect(sameDaily(daily, { ...daily, cover: false })).toBe(false)
    expect(
      merge(remote, { ...remote, daily: { ...daily, folder: 'Calendar' } }, remote).data.daily
        ?.folder,
    ).toBe('Calendar')
  })
})
