import type { Starter } from '../core/starters'

type Guide = {
  title: string
  description: string
  headline: string
  intro: string
  example: string
  sample: string[]
  steps: Array<[string, string]>
  extra: [string, string]
}

export const guides: Record<Starter['slug'], Guide> = {
  'second-brain': {
    title: 'How to build a second brain in Markdown',
    description:
      'Start a personal knowledge base with local Markdown notes, backlinks and a graph. Try a free connected ideas template in Mininote.',
    headline: 'Build a second brain.',
    intro:
      'A second brain is a place to put an idea today and find it again when it becomes useful. Start with one sentence you want to keep.',
    example: 'Quiet photographs',
    sample: [
      'The empty seat on a busy train says more about the journey than another picture of the station.',
      '## Where it came from',
      'The blue seat by the window on the way to Kyoto.',
      '## What it connects to',
      'Try a roll of film on the {{Evening walk}}. Look for spaces people have just left.',
    ],
    steps: [
      [
        'Give one thought a home',
        'Choose the Connected ideas template and name the note after the idea. “Photographing the quiet parts” is easier to spot in a search than “Train, Tuesday”. Describe what you saw in your own words and add just enough context to remember where you were.',
      ],
      [
        'Connect it to something you have',
        'Type two opening brackets, [[, and pick a note. Add a sentence explaining the connection. In the example, an observation from a train becomes an assignment for an evening walk. On the walk note, open Note options and choose Outline to see the link back.',
      ],
      [
        'Follow the graph in both directions',
        'Open Graph and choose This note to see its immediate neighbors. Follow one link. If the connection no longer makes sense, edit that sentence. Leave a note on its own when there’s no useful link yet.',
      ],
      [
        'Find the next question',
        'Open the Assistant, type / and choose Find connections. The local option looks for terms in the text. A connected model can draft a short explanation for each one. Review the suggestions, choose a folder and save only the ones you want.',
      ],
    ],
    extra: [
      'Can I bring an existing knowledge base?',
      'Yes. Start with a copy of the folder. Mininote reads nested Markdown notes, double-bracket links and ordinary Markdown links between files. Open complex notes in source mode to keep any syntax the block editor can’t represent.',
    ],
  },
  'study-notes': {
    title: 'Turn study notes into flashcards and quizzes',
    description:
      'Write study notes in Markdown, add LaTeX equations and review flashcards or a multiple-choice quiz. Start with a free study template.',
    headline: 'Study from your notes.',
    intro:
      'Start with a question. Write down what you remember, compare it with your source, then turn the part you missed into a short practice set.',
    example: 'Why is the photo blurry?',
    sample: [
      '## The question',
      'Why is the cyclist blurred when the houses are sharp?',
      '## Explain it from memory',
      'A slow shutter records the cyclist in several positions during one exposure. The houses stay still.',
      '## A worked example',
      'Compare two frames in {{Travel photography}}.',
    ],
    steps: [
      [
        'Turn a heading into a question',
        'Give one page to a topic you can explain in a few minutes. Choose the Study sheet template and put the question first. Close the book and write your answer. Include a worked example, an equation or a detail that would change the answer.',
      ],
      [
        'Check the difference',
        'Look back at the source. Fix any errors and note the step you skipped. For math, wrap an expression in a single dollar sign on each side, or type / and choose an equation block to give a longer formula its own line.',
      ],
      [
        'Make a practice set',
        'Select the passage you want to practice. Open the Assistant, type / and choose Make flashcards or Generate a quiz. Without a model, Mininote can hide words from your own sentences. With a model connected, ask it to vary the examples or compare two attached notes.',
      ],
      [
        'Check the cards before studying',
        'Open each question to check its answer. Edit unclear wording or remove a bad card. Choose Save & study to keep the set as Markdown. In Study, reveal the answer and rate each flashcard. Harder cards come back sooner.',
      ],
    ],
    extra: [
      'Where are my saved quizzes?',
      'Open Study to find saved sets, or open their Markdown files in Notes. They start in the Study folder unless you choose another location. Your review schedule is local by default. Turn on vault sync to pick up on another device, or export a vault ZIP to keep the schedule with your notes.',
    ],
  },
  'recipe-book': {
    title: 'Build a personal recipe book in Markdown',
    description:
      'Build a searchable recipe book with a free Markdown template. Check ingredients and cook one step at a time on your phone.',
    headline: 'Keep a recipe book.',
    intro:
      'Remember which version you cooked. Keep the ingredients, the steps and the one small change that made everyone ask for seconds.',
    example: 'Spaghetti al limone',
    sample: [
      'Serves 2 · 15 minutes',
      '## Ingredients',
      '- 180 g spaghetti',
      '- 1 lemon, 30 g butter, grated Parmesan',
      '## Next time',
      'Save a little pasta water. Stir in the zest at the end. Add to {{Dinner with friends}}.',
    ],
    steps: [
      [
        'Start with the dish',
        'Name a page after the dish you would look for on a Wednesday evening. Choose the Recipe template and enter the servings and time needed. Under Save to, pick a Recipes folder or choose New folder.',
      ],
      [
        'Write for the next cook',
        'Use the ingredients checklist for the shop and numbered steps for the kitchen. Keep temperatures, timings and quantities close to the step where they matter. Use a photo of your finished dish as the cover.',
      ],
      [
        'Cook from your phone',
        'When your Ingredients and Method sections are filled in, open Note options and choose Cook this recipe. Tick off ingredients as you go, then swipe through the steps. Tap a time such as 9 minutes for a visual countdown while the recipe is open. The checklist resets when you close it, so your original file stays clean.',
      ],
      [
        'Keep your changes',
        'Add a date under Next time and write one observation while it’s fresh. If you often make two versions, link them with double brackets so the original stays easy to find. Add a tag such as #weeknight to dishes you can make quickly.',
      ],
      [
        'Plan a meal with links',
        'Make a note called Dinner with friends. Type [[ and choose each recipe. Add a shopping checklist on the same page. If someone wants just one recipe, publish a read-only copy of that recipe from the web app. Review the text first.',
      ],
    ],
    extra: [
      'Can I change the recipe template?',
      'Yes. Choose Recipe in New note, expand Preview and choose Customize this template. Add fields like {{Oven temperature}} or a section for substitutions. Save the template under a name you’ll remember.',
    ],
  },
  'book-notes': {
    title: 'A reading journal and book notes in Markdown',
    description:
      'Keep a reading journal in Markdown. Save quotes with links to their sources, connect book notes and turn passages into flashcards. Free template included.',
    headline: 'Remember what you read.',
    intro:
      'You can finish a book and forget most of the plot while one scene stays with you for years. Give that scene a page of its own.',
    example: 'The Secret Garden',
    sample: [
      'By Frances Hodgson Burnett',
      '## A thought to keep',
      'Mary starts to pay attention to the people around her as she learns to look after the garden.',
      '## In the margins',
      'Notice how often someone listens for a sound before they see anything.',
      'Compare with {{Small acts of attention}}.',
    ],
    steps: [
      [
        'Make a reading list',
        'Start a note called Reading list and add a checklist for the books on your shelf. Create a book note when you start reading. In New note, set Template to Reading journal and enter the author. A date goes into the page automatically.',
      ],
      [
        'Give passages an address',
        'Put the chapter or page number in a heading. Select the line you want to remember and choose Save passage as note. Add a thought and pick a folder. The new note links back to the passage without changing your book notes.',
      ],
      [
        'Link across books',
        'When a theme returns, type [[ and pick the earlier note. If several books touch the same idea, create a separate note for it. In Graph, follow the connections from that idea back to the books.',
      ],
      [
        'Finish with a question',
        'In Notes, open More and choose Saved passages. Choose Select and pick lines from two books. Choose Ask AI and ask where the authors disagree, or use Flashcards to practice without a model. Review the selected titles and quotes first. Your private reflections stay separate.',
      ],
    ],
    extra: [
      'Can my book club edit one page together?',
      'Yes. Create a shared workspace in the web app and invite other readers. Copy just the discussion note into it. Members can edit pages in that workspace together while the rest of your reading journal stays in your personal vault.',
    ],
  },
  'daily-journal': {
    title: 'Keep a private daily journal in Markdown',
    description:
      'Start a private diary on your device with a simple daily journal template. Add dates, cover pictures and links between entries in plain Markdown.',
    headline: 'Keep a private journal.',
    intro:
      'A single detail is enough for an entry. Begin with something you heard or saw today and leave the rest of the page open.',
    example: 'A little before eight',
    sample: [
      'Wednesday · 07:54',
      '## One small thing I noticed',
      'The first tram was almost empty. Someone had left a paper bag of warm bread on the seat next to mine.',
      '## How it felt',
      'For a minute the whole carriage smelled like Sunday.',
    ],
    steps: [
      [
        'Choose a private place',
        'Open a folder you control on your computer, or use the local browser vault. If you share a device, use your own operating system account and screen lock. Local files can be read by anyone who can open that folder.',
      ],
      [
        'Use the date as a starting point',
        'In Notes, choose the date beside Today to open Calendar. Pick a day, choose Write an entry, then the Journal entry template. Set a folder and tick Use these settings for daily notes. Tomorrow, Today will open your next page with the same prompts.',
      ],
      [
        'Follow a small detail',
        'Write about a sound, a face or something that changed on a familiar street. Keep the prompts that help you and delete the rest. In a month, search for a place name or tag to find the entries that mention it.',
      ],
      [
        'Decide what leaves your device',
        'Keep sync off for a local diary. Leave the AI connection and sharing controls alone if you want to write privately. Export a backup before clearing site data, and keep it somewhere only you can access.',
      ],
    ],
    extra: [
      'Can I write without an account?',
      'Yes. Personal notes work without signing in. The browser vault lives in this browser profile. Open a local folder in a supported browser or the desktop app to keep ordinary files on disk.',
    ],
  },
  'daily-notes': {
    title: 'Daily notes and task lists in Markdown',
    description:
      'Organize quick notes, checklists and tomorrow’s first task in a daily Markdown page. Try a free daily notes template for work or home.',
    headline: 'Make a little room for today.',
    intro:
      'Keep one page open for the errands, half-formed ideas and reminders that arrive between everything else.',
    example: 'Friday, on the train',
    sample: [
      '## Today’s focus',
      '- Pick up the developed film',
      '- Send Maya the recipe',
      '## Quick notes',
      'The last frame on the roll is the one to print. Add it to {{Travel photography}}.',
      '## Carry forward',
      '- Ask the lab about a larger print',
    ],
    steps: [
      [
        'Give the day one page',
        'In Notes, choose the date beside Today to open Calendar. Choose Daily note settings, then pick Daily plan and the folder where these pages belong. Open Today to write down one task you can finish before the day gets crowded.',
      ],
      [
        'Capture the loose ends',
        'Type / on an empty line to add a checklist, heading or quote. Leave ideas as short sentences under Quick notes. Drag a block up when it becomes the next thing to do.',
      ],
      [
        'Give an idea more space',
        'When a sentence turns into a project, type [[ and choose a related page or make a new one. Keep the original sentence on today’s page. It will tell you why you started when you look back.',
      ],
      [
        'Close the day',
        'Check off what you finished. Move just the unfinished items you still care about into Carry forward. Start tomorrow’s page with the smallest one. Link a date with [[2026-04-04]] to find that note in Calendar beside the day’s entry.',
      ],
    ],
    extra: [
      'Can I share a plan without sharing my daily notes?',
      'You can publish a snapshot of a single note from the web app. Everything written in that snapshot is visible to anyone with its link. Choose Edit copy to remove personal details without changing your day’s private notes. Later, select only the updates you want people to see.',
    ],
  },
}
