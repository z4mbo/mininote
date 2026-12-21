import type { Note, Vault, Daily } from './model'
import { makeNote } from './model'
import { isTex, join, keyForPath, title, validatePath } from './paths'
import { starterFor } from './starters'
import { fillTemplate, templateFields, templatesOf } from './templates'
import { references } from './links'
import { proseMask } from './markdown'

export function dailyPreferences(value: Daily): Daily {
  if (
    !value ||
    typeof value.folder !== 'string' ||
    typeof value.cover !== 'boolean' ||
    typeof value.template !== 'string'
  )
    throw Error('Invalid daily note preferences.')
  const { folder, template, cover } = value
  if (/^templates(?:\/|$)/i.test(folder))
    throw Error('Choose a folder outside Templates for journal entries.')
  if (folder) validatePath(folder, true)
  if (template && !/^[a-z-]{1,48}$/.test(template)) {
    if (!/^templates\/.+\.md$/i.test(template))
      throw Error('Choose a Markdown template in Templates.')
    validatePath(template)
  }
  for (const path of [folder, template]) {
    if (
      path
        .split('/')
        .some(
          (part) =>
            part.toLowerCase() === 'node_modules' || new TextEncoder().encode(part).length > 255,
        )
    )
      throw Error('Choose a shorter, portable folder or template path.')
  }
  return { folder, template, cover }
}
export function sameDaily(a?: Daily, b?: Daily) {
  return (
    a === b ||
    !!(a && b && a.folder === b.folder && a.template === b.template && a.cover === b.cover)
  )
}
export function dayKey(date: Date) {
  return [
    String(date.getFullYear()).padStart(4, '0'),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-')
}
// Use local dates throughout. Parsing YYYY-MM-DD with new Date(string)
// instead would shift entries in negative UTC offsets.
export function readDay(key: string, clock = new Date()) {
  if (!/^\d{4}-\d\d-\d\d$/.test(key)) return
  const [year, month, day] = key.split('-').map(Number)
  const time = new Date(clock)
  time.setFullYear(year, month - 1, day)
  return year >= 1000 && year <= 9999 && dayKey(time) === key ? time : undefined
}
export function shiftDay(day: Date, by: number, unit: 'month' | 'day' = 'day') {
  const d = new Date(day)
  d.setHours(12, 0, 0, 0)
  if (unit === 'day') d.setDate(d.getDate() + by)
  else {
    d.setDate(1)
    d.setMonth(d.getMonth() + by)
    const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()
    d.setDate(Math.min(last, day.getDate()))
  }
  if (d.getFullYear() < 1000 || d.getFullYear() > 9999) return day
  return d
}
export function monthGrid(date: Date) {
  const first = new Date(date.getFullYear(), date.getMonth(), 1, 12)
  const offset = (first.getDay() + 6) % 7
  const last = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate()
  const cells = Math.max(35, Math.ceil((offset + last) / 7) * 7)
  return Array.from(
    { length: cells },
    (_, i) => new Date(date.getFullYear(), date.getMonth(), 1 + i - offset, 12),
  )
}
function dateOf(note: Note) {
  if (isTex(note.path)) return
  const head = title(note.path)
  const value = head.match(/^(?:Today · )?(\d{4}-\d\d-\d\d)(?:\b|_)/i)?.[1]
  if (value && readDay(value)) return value
  // A journal entry made with the bundled template can have a custom title.
  const key = note.text.match(/^\uFEFF?(\d{4}-\d\d-\d\d)(?: · \d\d:\d\d)?\r?\n/)?.[1]
  if (key && readDay(key) && /^#(?:journal|daily)\s*$/im.test(note.text)) return key
}

export function entryText(text: string) {
  const head = text.slice(0, 6000)
  if (/^\uFEFF?---\r?\n/.test(head) && !/\r?\n(?:---|\.\.\.)(?=\r?\n|$)/.test(head)) return ''
  for (const row of proseMask(head).split(/\r?\n/)) {
    const line = row.replace(/\0+/g, ' ').trim()
    if (!line || /^(?:#|\d{4}-\d\d-\d\d(?:\s|$)|!\[|[|=]|---)/.test(line)) continue
    const excerpt = line
      .replace(/^([>+\s*-]+|\d+\.\s+|\[[xX ]\]\s*)+/, '')
      .replace(/\[\[([^\]\n|]+)(?:\|([^\]\n]+))?\]\]/g, (_, name, alias) => alias || title(name))
      .replace(/!\[.*?\]\([^)]*\)/g, '')
      .replace(/\[([^\]\n]+)\]\([^)]*\)/g, '$1')
      .replace(/[*_~]/g, '')
      .trim()
    if (excerpt) return excerpt
  }
  return ''
}

export type DayList = { entries: Note[]; edits: Note[]; mentions: Note[] }
const empty = (): DayList => ({ entries: [], edits: [], mentions: [] })
export function dayIndex(notes: Note[]) {
  const days = new Map<string, DayList>()
  function on(key: string) {
    if (!days.has(key)) days.set(key, empty())
    return days.get(key)!
  }
  for (const note of notes) {
    if (note.trashed || /^templates\//i.test(note.path)) continue
    const date = dateOf(note)
    const edited = dayKey(new Date(note.modified))
    if (date) on(date).entries.push(note)
    if (edited !== date) on(edited).edits.push(note)
    if (!isTex(note.path) && /\d{4}-\d\d-\d\d/.test(note.text) && note.text.includes('[[')) {
      const seen = new Set<string>()
      for (const ref of references(note.text)) {
        if (ref.kind !== 'wiki') continue
        const key = title(ref.value)
        if (key !== date && !seen.has(key) && readDay(key)) {
          on(key).mentions.push(note)
          seen.add(key)
        }
      }
    }
  }
  for (const day of days.values()) {
    const byTime = (a: Note, b: Note) => b.modified - a.modified
    day.entries.sort(byTime)
    day.mentions.sort(byTime)
    day.edits.sort(byTime)
  }
  return days
}

export function dailyPlan(vault: Vault, notes: Note[], date: Date) {
  const key = dayKey(date)
  const fallback =
    vault.defaultFolder && !/^templates(?:\/|$)/i.test(vault.defaultFolder)
      ? vault.defaultFolder
      : 'Journal'
  const { folder, template, cover } = vault.daily ?? { folder: fallback, template: '', cover: true }
  const path = join(folder, key + '.md')
  const target = keyForPath(path)
  const exact = notes.find((n) => !n.trashed && keyForPath(n.path) === target)
  const active = exact
    ? []
    : notes.filter((n) => !n.trashed && !/^templates\//i.test(n.path) && !isTex(n.path))
  const match =
    exact ??
    active.find((n) => title(n.path) === key) ??
    active.find(
      (n) =>
        dateOf(n) === key &&
        (title(n.path) === 'Today · ' + key || /^#(?:daily|journal)\s*$/im.test(n.text)),
    )
  const custom = template
    ? templatesOf(notes).find((n) => keyForPath(n.path) === keyForPath(template))
    : undefined
  const starter = starterFor(template)
  const missing = !!template && !starter && !custom
  const text = (custom ?? starter)?.text ?? ''
  const fields = templateFields(text)
  const preset = starter?.slug ?? custom?.id
  return {
    folder,
    key,
    match,
    missing,
    preset,
    cover,
    fields,
    create() {
      if (missing || fields.length) throw Error('Choose a template and complete its fields.')
      validatePath(path)
      return makeNote(
        path,
        fillTemplate(text, key, folder, {}, date),
        cover ? { cover: starter?.art ?? custom?.cover, coverY: custom?.coverY } : {},
      )
    },
  }
}
