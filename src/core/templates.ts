import { foldersOf, join } from './paths'
import type { Note, Vault } from './model'

export function foldersFor(vault: Vault, notes: Note[]) {
  return [
    '',
    ...foldersOf([
      ...notes.filter((n) => !n.trashed).map((n) => n.path),
      ...vault.folders.map((p) => join(p, '_')),
      join(vault.defaultFolder ?? '', '_'),
    ]),
  ]
}

export function templatesOf(notes: Note[]) {
  return notes
    .filter((n) => !n.trashed && /^templates\//i.test(n.path))
    .sort((a, b) => a.path.localeCompare(b.path))
}
const variable = /\{\{\s*([\p{L}][\p{L}\d _-]{0,40}?)\s*\}\}/gu
const auto = new Set(['title', 'date', 'time', 'folder', 'year'])
export function* customFields(body: string) {
  for (const match of body.matchAll(variable)) {
    if (!auto.has(match[1].toLowerCase()))
      yield { name: match[1], start: match.index, end: match.index + match[0].length }
  }
}
export function templateFields(body: string) {
  return Array.from(new Set(Array.from(customFields(body), (field) => field.name))).slice(0, 20)
}
export function fillTemplate(
  body: string,
  name: string,
  folder: string,
  fields: Record<string, string>,
  now = new Date(),
) {
  const pad = (v: number) => String(v).padStart(2, '0')
  const builtIn: Record<string, string> = {
    title: name || 'Untitled',
    folder,
    year: String(now.getFullYear()),
    date: [now.getFullYear(), pad(now.getMonth() + 1), pad(now.getDate())].join('-'),
    time: [pad(now.getHours()), pad(now.getMinutes())].join(':'),
  }
  return body.replace(variable, (raw: string, key: string) => {
    const lower = key.toLowerCase()
    return auto.has(lower) ? builtIn[lower] : Object.hasOwn(fields, key) ? fields[key] : raw
  })
}
export const latexArticle = String.raw`\documentclass[11pt]{article}
\usepackage{amsmath,amssymb}
\title{Untitled}
\author{}
\date{\today}

\begin{document}
\maketitle

\section{Introduction}

\end{document}
`
export function beginArticle(name: string) {
  const escaped = name.replace(/[\\{}%$#&_~^]/g, (r) =>
    r === '~'
      ? '\\textasciitilde{}'
      : r === '^'
        ? '\\textasciicircum{}'
        : r === '\\'
          ? '\\textbackslash{}'
          : '\\' + r,
  )
  return latexArticle.replace('Untitled', () => escaped)
}
