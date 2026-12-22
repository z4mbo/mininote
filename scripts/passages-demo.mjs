import { zipSync, strToU8 } from 'fflate'
const lines = [
  [
    'Borrowed scenery',
    'Japanese gardens',
    'inokashira',
    'Shakkei',
    'A mountain can be part of a garden without a single stone being moved. The gardener only has to decide where the view begins.',
    'Look at the gap between the pines at Hōsen-in. Sketch what the branches leave out.',
  ],
  [
    'The hour before sunrise',
    'Kyoto in spring',
    'kyoto',
    'A slow morning',
    'The city is quietest just before sunrise. Start along the canal with a pocket notebook, when the only sound is water moving beneath the bridges.',
    'Walk the canal at first light.',
  ],
  [
    'Making room for silence',
    'Listening notes',
    'great-wave',
    'Ma',
    'The pause after the last note belongs to the music, too.',
    'Try this with a recording of rain.',
  ],
  [
    'A map of small things',
    'Kyoto in spring',
    'kyoto',
    'Along the canal',
    'Fallen blossoms show you the direction of the current long before you notice the water moving.',
    'Photograph only the surface of the water.',
  ],
  [
    'A place to return to',
    'The art of wandering',
    'seba',
    'Footpaths',
    'Walk the same path in a different season. It will tell you what you missed the first time.',
    'Return to the bridge in October.',
  ],
  [
    'The last train',
    'Japan by train',
    'ejiri',
    'By the river',
    'On a night train, two landscapes share the glass. Outside the river. Inside the faces of strangers.',
    'Remember the reflections.',
  ],
  [
    'A view in winter',
    'Japanese gardens',
    'inokashira',
    'First snow',
    'A bare branch traces the shape of the wind that bent it.',
    'Sketch the trees again in February.',
  ],
]
async function run(page, term) {
  await page.keyboard.press('Control+p')
  const field = page.getByLabel('Search commands')
  await field.fill(term)
  await field.press('Enter')
}
export async function showPassages(page, name) {
  page.setDefaultTimeout(5800)
  const button = (label) => page.getByRole('button', { name: label, exact: true })
  const files = {},
    meta = { format: 1, folders: [], notes: [], selected: 'Books/Japanese gardens.md' }
  if (!name.includes('Empty')) {
    for (const [i, [heading, origin, cover, section, excerpt, thought]] of lines.entries()) {
      const path = 'Books/' + origin + '.md'
      if (!files[path]) meta.notes.push({ path, cover, modified: 1764000000000 })
      files[path] = (files[path] ?? '') + '## ' + section + '\n\n' + excerpt + '\n\n'
      const clip = 'Passages/' + heading + '.md'
      files[clip] =
        '> ' +
        excerpt +
        '\n\n— [[/Books/' +
        origin +
        '#' +
        encodeURIComponent(section) +
        '|' +
        origin +
        ' · ' +
        section +
        ']]\n\n' +
        thought
      meta.notes.push({ path: clip, modified: Date.UTC(2026, 10, 12 - i, 12) })
    }
    files['.mininote/backup-v1.json'] = JSON.stringify(meta)
    const bytes = zipSync(
      Object.fromEntries(Object.entries(files).map(([k, s]) => [k, strToU8(s)])),
    )
    await run(page, 'backup')
    await page.getByLabel('Select backup ZIP').setInputFiles({
      name: 'Reading.zip',
      buffer: Buffer.from(bytes),
      mimeType: 'application/zip',
    })
    await page.locator('dialog[open]').waitFor({ state: 'hidden' })
    await page.locator('.prose').waitFor()
    if (name.includes('Sidebar')) {
      await page.keyboard.press('Control+Backslash')
      await button('More').click()
      await button('Saved passages').waitFor()
      return
    }
  }
  await run(page, 'Saved passages')
  await page.locator('.passage-book').waitFor()
  if (name.includes('Select') || name.includes('Review')) {
    await button('Select').click()
    await button('Include Passages/The hour before sunrise.md').click()
    await button('Include Passages/A map of small things.md').click()
    if (name.includes('Review')) {
      await button('Flashcards').click()
      await page.locator('.recall-results').waitFor()
      await page.locator('.toast').waitFor({ state: 'hidden' })
    }
  } else if (name.includes('Index')) await button('Browse').click()
}
