import { phraseMask, wordPattern } from '../core/markdown'
import { keyForPath, title } from '../core/paths'
import { linkIndex, references } from '../core/links'
import type { Note } from '../core/model'
import type { Term } from './tasks'
import { line } from '../study/decks'

// Prefer a small set of identifiable concepts to seven ordinary words.
// No model is involved. A draft can only quote text from the current input.
const stop = new Set(
  `
  the and or a an this these those my for you your with be can do all any from our after
  would about that been just into when over time what every only how like between then
  while before where around under have there here each are should will her but not don
  some they start put take get keep write bring its make things more way day his she one
  them their out first also want using next of in is at it to as were own had has was than
  which we i on so why many much could must does whom during again even through other
  little very same because find since both most often within use used such important
  called something few by without whose who means refer refers comes known defined follows
  gli il la lo un una uno le che da di dei del della nel con al per come cosa dove chi mi
  ho su sono fare si non tra nei alla sui mie dai miei mio appunti puoi fammi nelle sul
  degli io quali quale devo quando cerco trovare dammi perché perche alle sulla delle
  dello sulle questo questa questi queste quello quella quelli quelle più solo oggi viene
  vengono anche essere stato fatto deve può nella mentre oppure sempre prima dopo
  attraverso durante senza altro altri molto ogni esempio quindi permette hanno tutto
  tutti altre loro quanto grazie dato usato usata serve chiamato chiamata detto detta
  dalla dagli dalle dal allo ed e è ad ai agli ma intro introduction overview summary
  notes note conclusion conclusions references resources contents index tasks todos
  questions answers introduzione conclusione conclusioni riepilogo indice domande risposte
  esercizi won today tomorrow eventually times taken try keeps thing year week last wanted
  else going getting need needs being made found doing still walk words breakdown always
  morning afternoon usually read paragraph titled type open common action review check
  idea verso altra quel parole generali bisogna inoltre usa
`
    .trim()
    .split(/\s+/),
)
const word = /[\p{L}\d]+(?:[’'-][\p{L}\d]+)*(?:\+\+)?/gu
const determiner = /^(?:(?:the|an?|gli|il|lo|la|le|una?|uno|i) +|[ld]['’])/i
const definition =
  /^(.{2,65}?)(?:\s*(?:: | — | – | = )|\s+(?:is|are|means|refers to|è|sono|significa|si definisce|indica) )(?=\S.{6})/iu

function quote(text: string, key: string) {
  const clean = line(text).replace(/[ \t]+/g, ' ')
  if (clean.length <= 420) return clean
  const at = Math.max(0, keyForPath(clean).indexOf(key))
  const start = Math.min(Math.max(0, at - 140), clean.length - 420)
  const crop = clean.slice(start, start + 420)
  return (
    (start ? '…' : '') +
    crop.replace(/^[\uDC00-\uDFFF]|[\uD800-\uDBFF]$/g, '') +
    (start + 420 < clean.length ? '…' : '')
  )
}

type Candidate = {
  name: string
  strength: number
  examples: Set<string>
  count: number
  last: number
}

// Index the actual titles by their first word and distinct lengths. Thousands
// of files that share a prefix do not require thousands of full-text scans.
function titles(notes: Note[], current?: Note) {
  const names = new Map<string, string>()
  const starts = new Map<string, Set<number>>()
  const resolve = linkIndex(notes)
  const omit = new Set(
    current ? references(current.text).map((r) => resolve(r.value, current.path, r.kind)?.id) : [],
  )
  for (const n of notes) {
    if (
      n.trashed ||
      current?.id === n.id ||
      omit.has(n.id) ||
      /^Templates\//i.test(n.path) ||
      /^\uFEFF?---\r?\nmininote: (?:flashcards|quiz)\r?\n/.test(n.text)
    )
      continue
    const name = title(n.path),
      key = keyForPath(name)
    if (key.length < 2 || key.length > 78) continue
    const prefix = key.match(/^[\p{L}\d]+/u)?.[0]
    if (!prefix) continue
    names.set(key, name)
    const widths = starts.get(prefix)
    if (widths) widths.add(key.length)
    else starts.set(prefix, new Set([key.length]))
  }
  return (text: string, add: (name: string) => void) => {
    if (!names.size) return
    const lower = keyForPath(text)
    for (const hit of lower.matchAll(/[\p{L}\d_]+/gu)) {
      const widths = starts.get(hit[0])
      if (!widths) continue
      for (const size of widths) {
        const end = hit.index + size
        const name = names.get(lower.slice(hit.index, end))
        if (name && end <= lower.length && !/^[\p{L}\d_]/u.test(lower.slice(end, end + 2)))
          add(name)
      }
    }
  }
}

export function localTerms(text: string, hint = '', notes: Note[] = [], current?: Note): Term[] {
  const source = phraseMask(text.slice(0, 100000))
    .replace(/^[ \t]*\[[^\[\]\n]+\]:[^\n]*|^.*\|.*$/gm, '')
    .replace(/\0+/g, ' ')
    .replace(/^(?:[ \t]*>[ \t]*)?(?:[ \t]*(?:[-*+]|\d{1,9}[.)])[ \t]+)?(?:\[[ xX]\][ \t]+)?/gm, '')
  const matches = titles(notes, current)
  const ownName = current ? keyForPath(title(current.path)) : ''
  const ranked = new Map<string, Candidate>()
  const phrases = new Map<string, { first: string; row: number }>()
  let row = 0
  function add(raw: string, strength: number, example: string) {
    if (raw.length > 100) return
    const name = line(raw)
      .replace(/^[#*_,. -]+|[*_,. -]+$/g, '')
      .trim()
    const key = keyForPath(name)
    if (
      key === ownName ||
      key.length < 2 ||
      key.length > 78 ||
      !/\p{L}/u.test(name) ||
      (strength < 20 && stop.has(key) && !/^\p{Lu}{2,}/u.test(name))
    )
      return
    const found = ranked.get(key)
    const entry = found ?? { name, strength, count: 0, examples: new Set<string>(), last: -1 }
    if (!found) ranked.set(key, entry)
    if (strength > entry.strength) {
      entry.name = name
      entry.strength = strength
    }
    if (entry.last !== row) {
      entry.count++
      entry.last = row
    }
    if (example && entry.examples.size < 2) entry.examples.add(example)
  }
  const lines = source.split(/\n+|(?<=[.!?])\s+/)
  let priority = 100
  for (const requested of hint.split(/[,;\n]/, 24)) {
    const name = requested.trim()
    if (name.length < 2 || name.length > 78) continue
    const re = wordPattern(name)
    add(name, priority--, lines.find((s) => !s.startsWith('#') && re.test(s))?.trim() ?? '')
  }
  let heading = ''
  function subject(raw: string, weight: number, body: string) {
    const name = raw.trim().replace(/[*_]/g, '').replace(determiner, '')
    const words = name.match(word)
    if (
      !words?.length ||
      words.length > 6 ||
      (words.length > 1 && stop.has(words[0].toLowerCase())) ||
      /[?=!<>{}|/\\:]/.test(name)
    )
      return
    add(name, weight, body)
  }
  for (const input of lines) {
    const sentence = input.trim()
    if (!sentence) continue
    row++
    const head = /^#{1,6}\s+(.+)$/.exec(sentence)
    if (head) {
      if (heading) subject(heading, 6, '')
      heading = head[1]
      continue
    }
    const clean = sentence.replace(/[*_]/g, '')
    if (heading) {
      // A descriptive heading is useful, a label like “What to do” is not.
      if (!/^(?:a |an |things |what |how |my |the following |una? |cosa |come )/i.test(heading))
        subject(heading, 8, clean)
      heading = ''
    }
    matches(clean, (name) => add(name, 30, clean))
    const defines = definition.exec(clean)
    if (defines && !/^(?:the|a|an) /i.test(defines[1])) subject(defines[1], 14, clean)
    for (const h of sentence.matchAll(/(?:\*\*|__)([^*_\n]{2,78})(?:\*\*|__)/g))
      subject(h[1], 13, clean)
    let run: string[] = []
    let prev = 0
    for (const m of clean.matchAll(word)) {
      const key = m[0].toLowerCase()
      const name = m[0]
      const acronym = /^\p{Lu}{2,}[\d\p{Lu}]*$/u.test(name)
      if (!acronym && (stop.has(key) || name.length < 3 || !/^\p{L}/u.test(name))) {
        run = []
        continue
      }
      if (acronym || /^\p{L}+\p{Lu}\p{L}*/u.test(name) || name.endsWith('++')) add(name, 9, clean)
      else if (name.length >= 4) add(name, 1, clean)
      if (m.index !== prev + 1 || clean[prev] !== ' ') run = []
      prev = m.index + name.length
      run.push(name)
      if (run.length > 3) run.shift()
      for (let n = 2; n <= run.length; n++) {
        const phrase = run.slice(-n).join(' ')
        if (phrase.length > 78) continue
        const k = phrase.toLowerCase(),
          seen = phrases.get(k)
        if (!seen) phrases.set(k, { first: clean, row })
        else if (seen.row !== row) {
          if (!ranked.has(k)) add(phrase, 7 + n, seen.first)
          add(phrase, 7 + n, clean)
        }
      }
    }
    for (const m of clean.matchAll(
      /(?<![\p{L}\d_])\p{Lu}[\p{L}\d’'-]+(?:[ \t]+(?:(?:de|del|della|di|da|of(?: the)?|van|von) +)?(?:\p{Lu}[\p{L}\d’'-]+|\d+)){0,4}/gu,
    )) {
      const name = m[0].replace(determiner, '')
      if (m.index > 0 || name.includes(' ') || name.includes('-'))
        add(name, name.includes(' ') ? 11 : 9, clean)
    }
  }
  if (heading) subject(heading, 6, '')
  const score = (c: Candidate) =>
    c.strength + (c.strength >= 20 ? 0 : Math.min(4, Math.log2(c.count) * 2))
  const order = [...ranked.entries()].sort((a, b) => score(b[1]) - score(a[1]))
  const terms: Term[] = []
  for (const [key, c] of order) {
    if (terms.length >= 7 || (terms.length && score(c) < 3)) break
    if (score(c) < 3 && c.name.length < 6) continue
    if (terms.some((t) => wordPattern(c.name).test(t.title) || wordPattern(t.title).test(c.name)))
      continue
    const name = c.name
    terms.push({
      title:
        /\p{Lu}/u.test(name) || c.strength >= 20
          ? name
          : name.charAt(0).toUpperCase() + name.slice(1),
      body: [...c.examples].map((s) => '> ' + quote(s, key)).join('\n\n') || '## Notes\n',
    })
  }
  return terms
}
