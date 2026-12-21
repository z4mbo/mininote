import type { Note } from './model'
import { keyForPath, title } from './paths'
import { linkIndex, references } from './links'

// Common English and Italian words carry little information by themselves.
export const stop = new Set(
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
export const word = /[\p{L}\d]+(?:[’'-][\p{L}\d]+)*(?:\+\+)?/gu

// Index the actual titles by their first word and distinct lengths. Thousands
// of files that share a prefix do not require thousands of full-text scans.
export function titles(notes: Note[], current?: Note) {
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
  return (text: string, add: (name: string, index: number) => void) => {
    if (!names.size) return
    const lower = keyForPath(text)
    for (const hit of lower.matchAll(/[\p{L}\d_]+/gu)) {
      const widths = starts.get(hit[0])
      if (!widths) continue
      for (const size of widths) {
        const end = hit.index + size
        const name = names.get(lower.slice(hit.index, end))
        if (name && end <= lower.length && !/^[\p{L}\d_]/u.test(lower.slice(end, end + 2)))
          add(name, hit.index)
      }
    }
  }
}
