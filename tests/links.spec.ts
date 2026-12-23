import { test, expect, type Locator, type Page } from '@playwright/test'
import { start, body, button, title, source, saved, newNote, write } from './helpers'

async function selectText(page: Page, phrase: string, caret = false) {
  await body(page).evaluate(
    (root, { phrase, caret }) => {
      root.focus()
      const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
      let n: Node | null
      while ((n = walk.nextNode())) {
        const start = n.textContent!.indexOf(phrase)
        if (start < 0) continue
        const range = document.createRange()
        range.setStart(n, caret ? start + 1 : start)
        range.setEnd(n, caret ? start + 1 : start + phrase.length)
        const sel = getSelection()!
        sel.removeAllRanges()
        sel.addRange(range)
        return
      }
      throw Error('missing phrase')
    },
    { phrase, caret },
  )
  if (!caret) await expect(button(page, 'Link selection to note')).toBeVisible()
}
const preview = (page: Page) => page.getByRole('dialog', { name: 'Note preview' })
const wiki = (page: Page, label: string) => page.getByRole('link', { name: label, exact: true })
test('keyboard alias, undo, redo, reload and follow without losing the paragraph', async ({
  page,
}) => {
  await start(page)
  const words = 'the small camera'
  await selectText(page, words)
  await page.keyboard.press('Control+Shift+k')
  const field = page.getByLabel('Choose a linked note')
  await field.fill('Travel photo')
  await field.press('Enter')
  await expect(wiki(page, words)).toHaveAttribute('data-note', 'Travel/Travel photography')
  await expect(body(page)).toBeFocused()
  await page.keyboard.press('Control+z')
  await expect(wiki(page, words)).toHaveCount(0)
  await expect(body(page)).toContainText(words)
  await page.keyboard.press('Control+Shift+z')
  await expect(wiki(page, words)).toBeVisible()
  await saved(page)
  await page.reload()
  await expect(wiki(page, words)).toBeVisible()
  await page.keyboard.press('Control+Shift+e')
  await expect(source(page)).toHaveValue(
    /\[\[Travel\/Travel photography\|the small camera\]\] from my \[\[Packing list\]\]/,
  )
  await page.keyboard.press('Control+Shift+e')
  await expect(body(page)).toBeVisible()
  await selectText(page, words, true)
  await expect(page.locator('.wiki-punctuation')).toHaveCount(2)
  await page.keyboard.press('Alt+Enter')
  await expect(preview(page)).toContainText('Pack one camera')
  await page.keyboard.press('Escape')
  await expect(preview(page)).toHaveCount(0)
  await expect(body(page)).toBeFocused()
  await page.keyboard.press('Control+Enter')
  await expect(title(page)).toHaveValue('Travel photography')
})
test('preview a checklist and choose AI without sending a note', async ({ page }) => {
  const writes: string[] = []
  page.on('request', (req) => {
    if (req.method() !== 'GET') writes.push(req.method())
  })
  await start(page)
  await wiki(page, 'Packing list').hover()
  await expect(preview(page)).toContainText('Comfortable shoes')
  await button(page, 'Ask about both').click()
  await expect(button(page, 'Remove Packing list')).toBeVisible()
  await expect(page.getByLabel('AI instructions')).toHaveValue(/two notes/)
  expect(writes).toEqual([])
})
test('bracket menu inserts a legible nested link, unresolved previews only offer creation', async ({
  page,
}) => {
  await start(page)
  await newNote(page, 'Keyboard')
  await body(page).click()
  await page.keyboard.type('Read [[Travel photo')
  await expect(page.getByRole('option').first()).toContainText('Travel photography')
  await page.keyboard.press('Enter')
  await expect(wiki(page, 'Travel photography')).toBeVisible()
  await page.keyboard.type(' and [[The sound of water')
  await expect(page.getByRole('option').first()).toContainText('Create when opened')
  await page.keyboard.press('Enter')
  await wiki(page, 'The sound of water').hover()
  await expect(preview(page)).toContainText('no note here yet')
  await preview(page).getByRole('button', { name: 'New note' }).click()
  await expect(page.getByLabel('New note title')).toHaveValue('The sound of water')
  await page.keyboard.press('Escape')
  await expect(title(page)).toHaveValue('Keyboard')
})
test('preview relative markdown links without turning inline code into links', async ({ page }) => {
  await start(page)
  await newNote(page, 'Interlude')
  await write(
    page,
    '[Tomorrow](Travel/Kyoto%20in%20spring.md)\\n\\n`[[Ideas]]`'.replaceAll('\\n', '\n'),
  )
  await page.keyboard.press('Control+Shift+e')
  await expect(page.locator('.wiki-link')).toHaveCount(0)
  await wiki(page, 'Tomorrow').hover()
  await expect(preview(page)).toContainText('Kyoto in spring')
})

// Creates a note in a folder of its own, which may be new.
async function noteIn(page: Page, folder: string, name: string, text: string) {
  await page.keyboard.press('Control+Shift+m')
  await page.getByLabel('New note title').fill(name)
  await button(page, 'New folder').click()
  await page.getByLabel('Save to').fill(folder)
  await button(page, 'Create note').click()
  await expect(title(page)).toHaveValue(name)
  await write(page, text)
}
// The WebKit of Playwright loses the type of whatever a mouse drags, also on a bare page.
async function move(note: Locator, folder: Locator) {
  if (note.page().context().browser()!.browserType().name() !== 'webkit') return note.dragTo(folder)
  const dataTransfer = await note.page().evaluateHandle(() => new DataTransfer())
  await note.dispatchEvent('dragstart', { dataTransfer })
  await folder.dispatchEvent('dragover', { dataTransfer })
  await folder.dispatchEvent('drop', { dataTransfer })
}
// However the link is spelled by now.
const leadsTo = async (page: Page, words: string) => {
  await page.mouse.move(0, 0)
  await expect(preview(page)).toHaveCount(0)
  await body(page).getByRole('link').hover()
  await expect(preview(page)).toContainText(words)
  await page.keyboard.press('Escape')
}

test('links keep their note while a neighbor takes its name and gives it back', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await start(page)
  await newNote(page, 'Lemon')
  await write(page, 'The first lemon.')
  await noteIn(page, 'Food', 'Zest', 'Only the zest.')
  await noteIn(page, 'Food', 'Pasta', 'Grate a [[Lemon]] here.')
  await newNote(page, 'Plum')
  await write(page, 'The first plum.')
  // An empty folder leaves the list, and nothing could be put back in it.
  await noteIn(page, 'Attic', 'Box', 'Old letters.')
  await noteIn(page, 'Attic', 'Plum', 'Another plum.')
  await noteIn(page, 'Food', 'Cake', 'Halve a [[Plum]] here.')
  await page.keyboard.press('Control+BracketLeft')
  const file = (path: string) => page.locator(`.sidebar .note-line [title="${path}"]`)
  const folder = (path: string) => page.locator(`.sidebar .folder-row[title="${path}"]`)

  // By its title, while the note with the link is closed.
  for (const [from, to] of [
    ['Zest', 'Lemon'],
    ['Lemon', 'Zest'],
  ]) {
    await file(`Food/${from}.md`).click()
    await title(page).fill(to)
    await title(page).press('Enter')
    await expect(file(`Food/${to}.md`)).toBeVisible()
    await file('Food/Pasta.md').click()
    await leadsTo(page, 'The first lemon.')
  }

  // By a move, while the note with the link is open and in use.
  await file('Food/Cake.md').click()
  await expect(body(page).getByRole('link')).toHaveAttribute('data-note', 'Plum')
  await leadsTo(page, 'The first plum.')
  for (const [from, to, words] of [
    ['Attic', 'Food', ' Then stir'],
    ['Food', 'Attic', ' and wait.'],
  ]) {
    await body(page).click()
    await page.keyboard.press('Control+End')
    await page.keyboard.type(words)
    await move(file(from + '/Plum.md'), folder(to))
    await expect(file(to + '/Plum.md')).toBeVisible()
    await expect(title(page)).toHaveValue('Cake')
    await leadsTo(page, 'The first plum.')
  }
  await expect(body(page)).toHaveText(/ here\. Then stir and wait\.$/)

  await saved(page)
  await page.reload()
  await expect(title(page)).toHaveValue('Cake')
  await expect(body(page)).toHaveText(/ here\. Then stir and wait\.$/)
  await leadsTo(page, 'The first plum.')
  await body(page)
    .getByRole('link')
    .click({ modifiers: ['ControlOrMeta'] })
  await expect(title(page)).toHaveValue('Plum')
  await expect(body(page)).toHaveText('The first plum.')
})
