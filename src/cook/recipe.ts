import { proseMask } from '../core/markdown'

type Ingredient = { name: string; group?: string }
export type Recipe = {
  summary: string
  ingredients: Ingredient[]
  steps: string[]
  after: string[]
}

const foods = /^ingredient[sei]?\b/i
const methods =
  /^(?:(?:cooking )?(?:instructions?|steps|method|preparation|directions)|come si prepara|procedimento|preparazione|istruzioni|passaggi)\b/i
const notes = /^(?:next time|notes?|la prossima volta|appunti|consigli|annotazioni)[.:]?$/i
const item = /^(?:[-+*]|\d{1,5}[.)])(?:[ \t]+|$)/
const check = /^\[[ xX]\](?:[ \t]+|$)/

// A read-only view. Keep numbers, units, minus signs and punctuation as written.
// Never render embedded HTML, follow a link or load a remote image.
function label(line: string) {
  return line
    .replace(/!\[\[[^\]]+\]\]|!\[[^\]]*\]\([^)\n]*\)/g, '')
    .replace(/\[\[([^\]\n[]+)\]\]/g, (_, s: string) => s.split('|').at(-1)?.split('/').at(-1) ?? '')
    .replace(/\[([^\]\n[]+)\]\([^)\n]*\)/g, '$1')
    .replace(/<\/?[a-z][^<>\n]*>/gi, '')
    .replace(/(\*\*|__|\*|\x60)(.+?)\1/g, '$2')
    .replace(/\\([.#*_[\]\\])/g, '$1')
    .trim()
}

export function asRecipe(text: string): Recipe | undefined {
  if (text.length > 180000 || !/\bingredient[esi]?\b/i.test(text)) return
  const lines = proseMask(text.replace(/\r\n?/g, '\n'), true).replace(/\0/g, ' ').split('\n')
  const ingredients: Ingredient[] = [],
    steps: string[] = [],
    after: string[] = []
  let section: 'intro' | 'ingredients' | 'steps' | 'notes' | 'other' = 'intro'
  let group = '',
    summary = '',
    depth = 0,
    sub = '',
    continued = false
  for (let i = 0; i < lines.length; i++) {
    const current = lines[i].trim()
    if (!current) {
      continued = false
      continue
    }
    if (current.length > 4096) return
    const heading = /^(#{1,6})\s+/.exec(current)
    const underline = /^(={2,}|-{3,})$/.exec(lines[i + 1]?.trim() ?? '')
    const name = label(current.replace(/^#{1,6}\s+|\s+#+$/g, ''))
    const level = heading?.[1].length ?? (underline?.[0][0] === '=' ? 1 : 2)
    if (
      heading ||
      underline ||
      /^(?:\*\*|__)[^*]+(?:\*\*|__)$/.test(current) ||
      (/^[\p{L} ]{3,42}:?$/u.test(current) &&
        /^(ingredients?|ingredient[ie]|instructions|directions|method|preparation|steps|procedimento|preparazione|istruzioni|passaggi|next time|notes?|consigli|appunti):?$/i.test(
          current,
        ))
    ) {
      if (underline) i++
      if (foods.test(name)) {
        section = 'ingredients'
        group = name.replace(/^(?:ingredients?|ingredient[ei])\b\s*[:·–—-]?\s*/i, '')
      } else if (methods.test(name)) {
        section = 'steps'
        sub = ''
      } else if (notes.test(name)) {
        section = 'notes'
      } else if (heading || underline) {
        if (level > depth && section === 'ingredients') group = name
        else if (level > depth && section === 'steps') sub = name
        else if (section !== 'intro') section = 'other'
        continued = false
        continue
      } else {
        // Bold amounts and inline ingredient labels are still list content.
        if (section === 'ingredients' && name) ingredients.push({ name, group })
        if (section === 'steps' && name) steps.push(name)
        if (section === 'notes' && name) after.push(name)
        continue
      }
      depth = level
      continued = false
      continue
    }
    if (/^(?:#[\p{L}\d_/-]+\s*)+$/u.test(current) || /^[-_*]{3,}$/.test(current)) continue
    const list = item.test(current)
    const value = label(current.replace(item, '').replace(check, ''))
    if (!value || /^\{\{[^{}]*\}\}$/.test(value)) continue
    if (section === 'intro') {
      if (
        !summary &&
        /^(?:serves?|servings?|makes|portions?|per \d+|porzioni|dosi|tempo)\b/i.test(value)
      )
        summary = value
    } else if (section === 'ingredients') {
      if (!list && value.endsWith(':')) group = value.slice(0, -1)
      else if (continued && !list && /^\s{2,}/.test(lines[i]) && ingredients.length)
        ingredients[ingredients.length - 1].name += ' ' + value
      else ingredients.push({ name: value, group })
      continued = true
    } else if (section === 'steps') {
      if (continued && !list && steps.length) steps[steps.length - 1] += ' ' + value
      else steps.push(sub ? sub + ' · ' + value : value)
      sub = ''
      continued = true
    } else if (section === 'notes' && !/^\d{4}-\d\d-\d\d\s*[·-]?$/.test(value)) after.push(value)
    if (ingredients.length > 250 || steps.length > 180 || after.length > 100) return
  }
  if (
    ingredients.length &&
    steps.length &&
    ingredients.length <= 250 &&
    steps.length <= 180 &&
    after.length <= 100
  )
    return { summary, ingredients, steps, after }
}

export type Duration = { seconds: number; label: string }
// Only offer whole, unambiguous durations. A range, decimal, fraction or an
// additional timing in the same step needs the cook's own judgment.
export function duration(text: string): Duration | undefined {
  const time =
    /(\d{1,4})\s*(hours?|hrs?|h|ore|ora|minutes?|mins?|minut[io]|seconds?|secs?|second[io])\b/gi
  const matches = [...text.matchAll(time)]
  if (!matches.length || matches.length > 3) return
  let seconds = 0,
    lastUnit = 86400,
    end = 0
  for (const match of matches) {
    const before = text.slice(end, match.index)
    if (!end && /(?:[\d/–—-]|\d[.,]|\d\s*(?:to|or|and|a|o|e|[-–—]))\s*$/i.test(before)) return
    if (end && !/^\s*,?\s*(?:and|e)?\s*$/i.test(before)) return
    const unit = /^[ho]/i.test(match[2]) ? 3600 : /^m/i.test(match[2]) ? 60 : 1
    if (unit >= lastUnit || (end && Number(match[1]) >= 60)) return
    seconds += Number(match[1]) * unit
    lastUnit = unit
    end = match.index + match[0].length
  }
  if (!seconds || seconds > 24 * 3600 || /^\s+(?:and a half|e mezz[ao])/i.test(text.slice(end)))
    return
  return { seconds, label: text.slice(matches[0].index, end) }
}

export function displayTime(seconds: number) {
  const n = Math.max(Math.ceil(seconds), 0)
  const pad = (v: number) => String(v).padStart(2, '0')
  return (
    (n >= 3600 ? Math.floor(n / 3600) + ':' : '') + pad(Math.floor(n / 60) % 60) + ':' + pad(n % 60)
  )
}
