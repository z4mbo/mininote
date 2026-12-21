import { describe, expect, it } from 'vitest'
import { asRevision, changesSyntax, locate } from '../src/ai/passage'
import {
  linkPlan,
  localTerms,
  parseOutput,
  safeName,
  saveDeckPlan,
  taskPrompt,
} from '../src/ai/tasks'
import { additionalContext, intent } from '../src/ai/intent'
import { practiceFromText } from '../src/ai/practice'
import {
  deckText,
  noteRef,
  parseDeck,
  schedule,
  delayLabel,
  cardId,
  type Deck,
} from '../src/study/decks'
import { makeNote } from '../src/core/model'
import { linkIndex, linkTargets } from '../src/core/links'

const note = makeNote(
  'Field notes/100% #1 [original].md',
  '## Ferns\r\n\r\nThe fern grow in shade. This fern is rare.\r\n',
)
const terms = [{ title: 'Fern', body: 'A small plant.' }]
const facts = [
  'Mitosis is the division of a cell’s nucleus.',
  'Meiosis is the process that produces reproductive cells.',
  'Osmosis is the movement of water through a membrane.',
  'Diffusion is movement from a high concentration to a lower concentration.',
  'Photosynthesis is how plants convert light energy into chemical energy.',
].join('\n')

describe('passage targeting', () => {
  it('maps a repeated passage by the actual selection and preserves surrounding whitespace', () => {
    const source = 'First\r\n  About a fox. \r\n\r\n  About a fox. \r\n'
    const all = source.replaceAll('\r\n', '\n')
    const selection = '  About a fox. \n'
    expect(locate(source, selection)).toBeNull()
    const where = locate(source, selection, {
      before: all.slice(0, all.lastIndexOf(selection)),
      all,
    })
    expect(source.slice(where!.from, where!.to)).toBe('  About a fox. \r\n')
    expect(asRevision(source, where!, 'About an arctic fox.')).toBe(
      'First\r\n  About a fox. \r\n\r\n  About an arctic fox. \r\n',
    )
  })
  it('refuses to infer offsets if rendered and stored repetitions differ', () => {
    expect(
      locate('---\ntitle: Fog\n---\nFog. Fog.', 'Fog', { before: 'Fog. ', all: 'Fog. Fog.' }),
    ).toBeNull()
    expect(locate('First **word** here', 'First word')).toBeNull()
    expect(
      locate('**Fern** and Fern.', 'Fern', { before: 'Fern and ', all: 'Fern and Fern.' }),
    ).toEqual({ from: 13, to: 17 })
  })
  it('retains the document newline convention when a paragraph changes', () => {
    const range = locate(note.text, 'The fern grow in shade.')!
    expect(asRevision(note.text, range, 'Ferns grow in shade.\nThey like water.')).toBe(
      '## Ferns\r\n\r\nFerns grow in shade.\r\nThey like water. This fern is rare.\r\n',
    )
  })
  it.each([
    '[[Home]]',
    '[Mom](book.md)',
    'code \x60foo\x60',
    '#tag',
    '$$x^2$$',
    '---\nprivate: true\n---',
    '<!-- comment -->',
    '~~~ts\nconst one=1\n~~~',
  ])('catches protected changes in %s', (part) => {
    const before = part + '\nThe cat sleep.'
    expect(changesSyntax(before, part + '\nThe cat sleeps.')).toBe(false)
    expect(changesSyntax(before, 'The cat sleeps.')).toBe(true)
  })
})

describe('AI review and note creation', () => {
  it('parses only valid bounded drafts and discards unrecognised properties', () => {
    expect(
      parseOutput(
        'create',
        '\x60\x60\x60json\n{"title":"  New note ","body":"Text","folder":"ignored"}\n\x60\x60\x60',
      ),
    ).toEqual({ kind: 'create', title: 'New note', body: 'Text' })
    expect(() => parseOutput('create', '{"title":"ok"}')).toThrow()
    expect(() => parseOutput('ask', '')).toThrow()
    expect(() => parseOutput('grammar', 'x'.repeat(200001))).toThrow()
    expect(() => parseOutput('flashcards', 'too long...')).toThrow('incomplete')
    expect(() =>
      parseOutput(
        'quiz',
        JSON.stringify({
          cards: [{ question: 'Really?', choices: ['Yes', 'yes'], correct: 0, explanation: 'Why' }],
        }),
      ),
    ).toThrow('format')
    expect(() =>
      parseOutput(
        'quiz',
        JSON.stringify({
          cards: [{ question: 'Really?', choices: ['Yes', 'No'], correct: 2, explanation: 'Why' }],
        }),
      ),
    ).toThrow('format')
    expect(safeName('NUL')).toBe('New note')
    expect(safeName('../../../not a path')).not.toMatch(/[\\/]/)
  })
  it('offers typed actions without treating general questions as commands', () => {
    expect(intent('Could you please make me a quiz?')).toBe('quiz')
    expect(intent('Generate 8 flashcards on this')).toBe('flashcards')
    expect(intent('Trova i concetti chiave')).toBe('scan')
    expect(intent('Correggi la grammatica')).toBe('grammar')
    expect(intent('Create a page about ferns')).toBe('create')
    expect(intent('How do I make a quiz?')).toBeUndefined()
    const input = additionalContext('Here', [{ name: 'Fieldwork', text: 'Ferns' }])
    expect(input).toContain('Ferns')
    expect(input).not.toContain('Previous')
    expect(taskPrompt('ask', input, 'What did I see?')).toContain(JSON.stringify(input))
  })
  it('deduplicates ideas and links the selected occurrence only', () => {
    const range = locate(note.text, 'This fern is rare.')!
    const plan = linkPlan(note, [note], [...terms, ...terms], 'Connections', true, range)
    expect(plan.inline).toBe(1)
    expect(plan.added).toHaveLength(1)
    expect(plan.updated).toBe(
      '## Ferns\r\n\r\nThe fern grow in shade. This [[Connections/Fern|fern]] is rare.\r\n',
    )
    expect(plan.added[0].text).toContain(noteRef(note))
    const [ref] = linkTargets(plan.added[0].text)
    expect(linkIndex([note])(ref, plan.added[0].path)?.id).toBe(note.id)
  })
  it('reuses an existing file without overwriting it or double-linking', () => {
    const existing = makeNote('Biology/Fern.md', 'My own observations')
    const result = linkPlan(note, [note, existing], terms)
    expect(result.added).toHaveLength(0)
    expect(result.updated).toContain('[[Biology/Fern|fern]]')
    expect(existing.text).toBe('My own observations')
    const linked = { ...note, text: result.updated }
    expect(linkPlan(linked, [linked, existing], terms).links).toHaveLength(0)
  })
  it('leaves protected words and tables alone and appends a connection when needed', () => {
    const source = makeNote(
      'Log.md',
      '---\ntitle: Fern\n---\n| Fern | cost |\n\n#Fern $Fern$ \x60fern\x60 https://example.com/fern\n',
    )
    const result = linkPlan(source, [source], terms)
    expect(result.inline).toBe(0)
    expect(result.updated.startsWith(source.text)).toBe(true)
    expect(result.appended).toBe(1)
    expect(linkPlan(note, [note], terms, '', true, null).inline).toBe(0)
    expect(linkPlan(note, [note], terms, '', false).updated).toContain('\r\n## Connections\r\n')
    expect(
      localTerms(source.text.replace('| Fern | cost |', '')).map((t) => t.title),
    ).not.toContain('Fern')
  })
  it('honors Markdown path rules while considering previously unresolved references', () => {
    const source = makeNote(
      'Daily/Page.md',
      '[[Fern]] [[Root]] [History](Path.md)\nA Fern is nearby.',
    )
    const result = linkPlan(
      source,
      [source],
      ['Fern', 'Root', 'Path'].map((title) => ({ title, body: 'Fact' })),
    )
    expect(result.added).toHaveLength(3)
    expect(result.appended).toBe(1)
    expect(result.inline).toBe(0)
    expect(result.updated).toContain('[[Connections/Path|Path]]')
  })
  it('finds the nearest following paragraph for a heading even when prose repeats', () => {
    const input = 'I saw something.\n\n## Liguria\n\nI saw something.\n\n## Basil\n\nFresh leaves.'
    const terms = localTerms(input)
    expect(terms.find((t) => t.title === 'Liguria')?.body).toBe('> I saw something.')
    expect(terms.find((t) => t.title === 'Basil')?.body).toBe('> Fresh leaves.')
  })
  it('prioritizes requested terms, excludes private code and never runs note instructions', () => {
    const list = localTerms(
      '---\nsecret: alpaca\n---\n' + facts + '\n~~~\nsealedword\n~~~',
      'Osmosis',
    )
    expect(list[0].title).toBe('Osmosis')
    expect(JSON.stringify(list)).not.toMatch(/alpaca|sealedword/i)
  })
})

describe('study', () => {
  const quiz: Deck = {
    kind: 'quiz',
    cards: [
      {
        question: 'Which animal?',
        choices: ['Bat', 'Goat', 'Mouse'],
        correct: 1,
        explanation: 'Goats have horns.',
      },
    ],
  }
  it('round-trips an editable Markdown quiz including its source, answers and explanation', () => {
    const text = deckText(quiz, note)
    expect(parseDeck(text.replaceAll('\n', '\r\n'))).toEqual(quiz)
    expect(parseDeck(text.replace('- [x]', '- [ ]'))).toBeNull()
    expect(parseDeck(text.replace('- [ ]', '- [x]'))).toBeNull()
    expect(parseDeck('## Heading\n\nnot a study set')).toBeNull()
    const saved = saveDeckPlan(note, [note], quiz)
    expect(saved.path).toBe('Study/100% #1 [original] · Quiz.md')
    expect(saveDeckPlan(note, [note, saved], quiz).path).toBe(
      'Study/100% #1 [original] · Quiz 2.md',
    )
  })
  it('builds genuine omissions with verifiable correct answers and distinct choices', () => {
    expect(practiceFromText('flashcards', facts, 'Photosynthesis', 2).cards[0]).toMatchObject({
      answer: 'Photosynthesis',
    })
    const set = practiceFromText('quiz', facts, '', 5)
    expect(parseDeck(deckText(set))).toEqual(set)
    if (set.kind !== 'quiz') throw Error('Expected quiz')
    expect(set.cards).toHaveLength(5)
    for (const card of set.cards) {
      expect(card.choices).toHaveLength(4)
      expect(new Set(card.choices).size).toBe(card.choices.length)
      expect(card.question.replace('_____', card.choices[card.correct])).toBe(card.explanation)
      expect(facts).toContain(card.explanation)
    }
    const cards = practiceFromText('flashcards', facts, 'Mitosis', 3)
    expect(parseDeck(deckText(cards))).toEqual(cards)
    expect(() => practiceFromText('quiz', 'Very short', '', 3)).toThrow()
  })
  it('resets missed cards quickly and preserves progress across a reorder of choices', () => {
    const a = quiz.cards[0]
    const b = { ...a, choices: ['Goat', 'Bat', 'Mouse'], correct: 0 }
    expect(cardId(a)).toBe(cardId(b))
    const good = schedule(undefined, 'good', 100)
    expect(good.interval).toBe(2)
    expect(delayLabel(schedule(good, 'easy', 100))).toBe('6 days')
    expect(schedule(good, 'again', 100)).toEqual({ reps: 2, last: 100, due: 60100, interval: 0 })
  })
})
