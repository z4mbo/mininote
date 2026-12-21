// A synthetic notebook, no saved vault or provider connection required.
import assert from 'node:assert/strict'
import { runnerImport } from 'vite'

const load = async (name) =>
  (await runnerImport('./src/' + name + '.ts', { configFile: false })).module
const { localTerms, linkPlan } = await load('ai/tasks')
const { practiceFromText } = await load('ai/practice')
const { phraseMask } = await load('core/markdown')
const count = 700
const lines = Array.from(
  { length: count },
  (_, i) =>
    '## Lesson ' +
    i +
    '\nTopic ' +
    i +
    ' is a slightly longer phrase to explain a little about topic ' +
    i +
    '.',
).join('\n')
const note = { id: 'a', path: 'Entry.md', text: lines, modified: 0 }
const notes = Array.from({ length: 3999 }, (_, i) => ({
  id: '' + i,
  path: 'Category' + (i % 18) + '/City name ' + i + '.md',
  text: '',
  modified: 0,
}))
const terms = Array.from({ length: 8 }, (_, i) => ({ title: 'Entry ' + i, body: 'Description.' }))
const punctuation = '[('.repeat(count * 3) + '<'.repeat(count * 3)
const { discover } = await load('core/discover')
const anchor = {
  id: 'a',
  path: 'Spring journal.md',
  text: 'Carry the brass telescope past the rocks.',
  modified: 0,
}
const pages = [
  anchor,
  ...notes.map((n, i) => ({
    ...n,
    text:
      i === 188
        ? 'Look through the brass telescope.'
        : 'Here are a few paragraphs in the notebook. We should talk about the history of the city. History is all around us. In this example we explore daily changes in the market. ' +
          i,
  })),
]
const work = {
  discover: [() => discover(anchor, pages).at(0)?.id, '188'],
  scan: [() => localTerms(lines, '', [], note).length, 7],
  quiz: [() => practiceFromText('quiz', lines, '', 12).cards.length, 12],
  links: [() => linkPlan(note, [note, ...notes], terms).links.length, 8],
  punctuation: [() => phraseMask(punctuation).length, punctuation.length],
}
const times = {}
for (const [name, [fn, count]] of Object.entries(work)) {
  const samples = []
  for (let i = 0; i < 5; i++) {
    const start = performance.now()
    const result = fn()
    samples.push(performance.now() - start)
    assert.equal(result, count)
  }
  times[name] = Math.round(samples.sort((a, b) => a - b)[2] * 10) / 10
}
console.log(JSON.stringify({ sections: count, notes: notes.length + 1, medianMs: times }))
// This threshold catches second-long regressions while allowing slow CI hosts.
assert.ok(
  Object.values(times).every((ms) => ms < 650),
  'Check for repeated full-document scans',
)
