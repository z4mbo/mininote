import { demoDecks } from '../study/decks'
import { makeNote } from './model'

export function starterNotes() {
  const notes = [
    makeNote(
      'Travel/Kyoto in spring.md',
      `The city is quietest just before sunrise. Start along the canal with a pocket notebook, when the only sound is water moving beneath the bridges.

## A slow morning

- [x] Catch the first train to Fushimi Inari
- [ ] Walk the Philosopher’s Path
- [ ] Find a seat by the garden at Hōnen-in

> Leave a little room in the day for getting lost.

Meter for the shadows and let the sky go pale. *Portra forgives almost everything.*

\`\`\`text
05:50   first light     1/30    f/2.0
06:20   mist on water   1/60    f/2.8
07:10   open shade      1/250   f/4.0
\`\`\`

## Things to bring

A roll of Portra 400 and the small camera from my [[Packing list]]. Walk slowly and gather a few frames for [[Travel photography]].

#travel #japan`,
      { favorite: true, cover: 'kyoto' },
    ),
    makeNote(
      'Ideas.md',
      `Small things worth coming back to.

- A collection of overheard sentences
- A map of the best places to sit and read
- A photo essay about waiting for a train

Try a photo walk from [[Kyoto in spring]] or a prompt from [[Morning pages]].

## This week

Try writing one paragraph about an ordinary thing each morning. Start with the blue cup.`,
      { favorite: true },
    ),
    makeNote(
      'Journal/Morning pages.md',
      `Open a window. Set a timer for ten minutes. Keep your hand moving.

## Today

There was a rectangle of light on the kitchen table this morning. It moved almost the entire width of the table while the coffee cooled.`,
    ),
    makeNote(
      'Travel/Packing list.md',
      `A small bag for [[Kyoto in spring]].

- [x] Passport and tickets
- [x] Film camera
- [ ] Comfortable shoes
- [ ] Rain jacket
- [ ] Pocket notebook`,
    ),
    makeNote(
      'Reading list.md',
      `## On the nightstand

- [ ] *A Tale for the Time Being* — Ruth Ozeki
- [ ] *The Peregrine* — J. A. Baker
- [x] *In Praise of Shadows* — Jun’ichirō Tanizaki

## For later

- *Invisible Cities* — Italo Calvino
- *The Summer Book* — Tove Jansson

Write about the light in these books in [[Morning pages]].`,
    ),
    makeNote(
      'Travel/Travel photography.md',
      `Pack one camera, one lens and a spare roll of film. Check the [[Packing list]] the night before.

## A small exercise

Take five pictures at the same spot in different light. Save the strongest frame for [[Ideas]].

#travel #photography`,
    ),
    makeNote(
      'Journal/Evening walk.md',
      `Bring the pocket notebook from [[Travel photography]]. Pick one observation to expand in tomorrow’s [[Morning pages]].

#journal`,
    ),
    makeNote(
      'Travel/Japan by train.md',
      `Allow an afternoon to reach the next town. Start the trip with [[Kyoto in spring]], then pick up a book from the [[Reading list]] for the journey.

#japan #travel`,
    ),
    makeNote(
      'Welcome to Mininote.md',
      `This is your own editable notebook. The examples are yours to keep or move to the trash.

## Write in blocks

Type **/** on a new line to add a heading, checklist, quote or code block. Select a few words to format them. Hover in the left margin to drag a block.

## Make connections

Type two opening brackets to link a note, like [[Ideas]]. Open the outline to see headings and incoming links. Search everything with **Ctrl or ⌘ K**.

## Keep your files

The notebook in the left corner holds your notes, Graph and Study. The knot in the right corner opens the assistant. On a touch screen, slide the page sideways. Choose the notebook’s name to open a folder, create a vault or export a Markdown archive. Sync and AI are opt-in.`,
    ),
  ]
  const covers: Record<string, string> = {
    'Travel/Travel photography.md': 'great-wave',
    'Journal/Evening walk.md': 'dusk',
    'Journal/Morning pages.md': 'lilies',
    'Travel/Japan by train.md': 'ejiri',
    'Reading list.md': 'ink',
    'Study/Japanese phrases.md': 'summit',
  }
  notes.push(...demoDecks(notes[0]).map((n) => makeNote(n.path, n.text)))
  for (const n of notes) if (covers[n.path]) n.cover = covers[n.path]
  return notes.map((n, i) => ({ ...n, modified: Date.now() - i * 60000 }))
}
