// Starters are bundled patterns. Opening the gallery never adds files to a
// vault. Custom templates are ordinary editable notes in Templates/.
export const starters = [
  {
    slug: 'second-brain',
    name: 'Second brain',
    short: 'Ideas',
    art: 'great-wave',
    tone: '#233a4d',
    label: 'Connected ideas',
    title: 'One idea worth keeping',
    hint: 'Link a thought to its source, then explore the connections in your graph.',
    text: `## In my own words

{{Idea}}

## Where it came from

## What it connects to

## A question to follow

#idea
`,
  },
  {
    slug: 'study-notes',
    name: 'Study notes',
    short: 'Study',
    art: 'summit',
    tone: '#89412d',
    label: 'Study sheet',
    title: 'A new topic',
    hint: 'Explain it from memory, check the gaps and make a quiz.',
    text: `## The question

{{Question}}

## Explain it from memory

## A worked example

## What I missed

- [ ] Check the source
- [ ] Try again without looking

#study
`,
  },
  {
    slug: 'recipe-book',
    name: 'Recipes',
    short: 'Recipe',
    art: 'katakura',
    tone: '#3b5140',
    label: 'Recipe',
    title: 'A new recipe',
    hint: 'Remember the version you actually cooked, right down to the last pinch.',
    text: `Serves {{Servings}} · {{Time needed}}

## Ingredients

- [ ]\x20

## Method

1.\x20

## Next time

{{date}} ·\x20

#recipe
`,
  },
  {
    slug: 'book-notes',
    name: 'Book notes',
    short: 'Book',
    art: 'train',
    tone: '#494550',
    label: 'Reading journal',
    title: 'A new book',
    hint: 'Keep the page number, the idea and the reason it stayed with you.',
    text: `By {{Author}} · Started {{date}}

## A thought to keep

## In the margins

Page\x20

## A connection

## After the last page

#reading
`,
  },
  {
    slug: 'daily-journal',
    name: 'Journal',
    short: 'Journal',
    art: 'lilies',
    tone: '#46556a',
    label: 'Journal entry',
    title: '{{date}}',
    hint: 'Keep a private diary of the small details you want to remember.',
    text: `{{date}} · {{time}}

## One small thing I noticed

## How it felt

## What I want to carry into tomorrow

#journal
`,
  },
  {
    slug: 'daily-notes',
    name: 'Daily notes',
    short: 'Today',
    art: 'isawa',
    tone: '#714633',
    label: 'Daily plan',
    title: 'Today · {{date}}',
    hint: 'Give errands, loose thoughts and tomorrow’s first task a home.',
    text: `{{date}}

## Today’s focus

- [ ]\x20

## Quick notes

## Carry forward

- [ ]\x20

#daily
`,
  },
] as const
export type Starter = (typeof starters)[number]
export function starterFor(slug?: string | null) {
  return starters.find((item) => item.slug === slug)
}
