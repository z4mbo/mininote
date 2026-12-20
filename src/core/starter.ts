import { makeNote } from './model'

export function starterNotes(){
  const notes=[
    makeNote('Travel/Kyoto in spring.md',`The city is quietest just before sunrise. Start along the canal, when the only sound is water moving beneath the bridges.

## A slow morning

- [x] Catch the first train to Fushimi Inari
- [ ] Walk the Philosopher’s Path
- [ ] Find a seat by the garden at Hōnen-in

> Leave a little room in the day for getting lost.

## Things to bring

A pocket notebook, a roll of Portra 400, and the small camera from my [[Packing list]].

#travel #japan`,{favorite:true,cover:'kyoto'}),
    makeNote('Ideas.md',`Small things worth coming back to.

- A collection of overheard sentences
- A map of the best places to sit and read
- A photo essay about waiting for a train

## This week

Try writing one paragraph about an ordinary thing each morning. Start with the blue cup.`,{favorite:true}),
    makeNote('Journal/Morning pages.md',`Open a window. Set a timer for ten minutes. Keep your hand moving.

## Today

There was a rectangle of light on the kitchen table this morning. It moved almost the entire width of the table while the coffee cooled.`),
    makeNote('Travel/Packing list.md',`A small bag for [[Kyoto in spring]].

- [x] Passport and tickets
- [x] Film camera
- [ ] Comfortable shoes
- [ ] Rain jacket
- [ ] Pocket notebook`),
    makeNote('Reading list.md',`## On the nightstand

- [ ] *A Tale for the Time Being* — Ruth Ozeki
- [ ] *The Peregrine* — J. A. Baker
- [x] *In Praise of Shadows* — Jun’ichirō Tanizaki

## For later

- *Invisible Cities* — Italo Calvino
- *The Summer Book* — Tove Jansson`),
    makeNote('Welcome to Mininote.md',`This is your own editable notebook. The examples are yours to keep or move to the trash.

## Write in blocks

Type **/** on a new line to add a heading, checklist, quote or code block. Select a few words to format them. Hover in the left margin to drag a block.

## Make connections

Type two opening brackets to link a note, like [[Ideas]]. Open the outline to see headings and incoming links. Search everything with **Ctrl or ⌘ K**.

## Keep your files

Open the vault menu at the top left to choose a folder, create a vault or export a Markdown archive. Nothing is uploaded until you connect a sync service.`),
  ]
  return notes.map((n,i)=>({...n,modified:Date.now()-i*60000}))
}
