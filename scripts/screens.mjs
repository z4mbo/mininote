import { showPassages } from './passages-demo.mjs'
import { showConnection } from './connection-demo.mjs'
import { showBlocks } from './block-demo.mjs'
import { showForm } from './template-demo.mjs'
import { showCook } from './cook-demo.mjs'
import { showSync } from './sync-demo.mjs'
import { showProof } from './proof-demo.mjs'
import assert from 'node:assert/strict'
import { preview } from 'vite'
import { chromium, webkit } from '@playwright/test'
import { mkdir, readFile } from 'node:fs/promises'

const external = process.env.MININOTE_PREVIEW
const host = external
  ? null
  : await preview({
      preview: { host: '127.0.0.1', port: 4388, strictPort: false },
      logLevel: 'error',
    })
const base = external ?? host.resolvedUrls.local[0]
const browser = await (process.env.WEBKIT ? webkit : chromium).launch()
await mkdir('artifacts/screens', { recursive: true })
const scenes = {
  download: [1320, 840, '/?download'],
  downloadPhone: [390, 844, '/?download'],
  downloadMini: [320, 568, '/?download'],
  downloadTablet: [720, 740, '/?download'],
  downloadPrint: [1100, 760, '/?download'],
  downloadCheck: [1200, 820, '/?download'],
  downloadCheckPhone: [390, 844, '/?download'],
  downloadHashesPhone: [390, 844, '/?download'],
  downloadFailedPhone: [390, 844, '/?download'],
  passages: [1260, 840, '/app'],
  passagesDark: [1260, 840, '/app'],
  passagesPhone: [390, 844, '/app'],
  passagesMini: [320, 568, '/app'],
  passagesSelect: [1260, 840, '/app'],
  passagesSelectPhone: [390, 844, '/app'],
  passagesIndexPhone: [390, 844, '/app'],
  passagesReview: [1260, 840, '/app'],
  passagesReviewPhone: [390, 844, '/app'],
  passagesEmpty: [1100, 800, '/app'],
  passagesEmptyPhone: [390, 844, '/app'],
  passagesSidebar: [1240, 830, '/app'],
  slashFormatClipping: [1240, 830, '/app'],
  slashFormatClippingPhone: [390, 844, '/app'],
  slashFormatClippingDark: [1240, 830, '/app'],
  slashFormatClippingMini: [320, 570, '/app'],
  slashFormatClippingSaved: [1240, 830, '/app'],
  slashFormatClippingSavedPhone: [390, 844, '/app'],
  slashFormatClippingNewPhone: [390, 844, '/app'],
  slashFormatClippingJump: [1240, 830, '/app'],
  slashFormatCreatePhone: [390, 844, '/app'],
  aiSetup: [1280, 830, '/app?panel=ai'],
  aiSetupChatPhone: [390, 844, '/app?panel=ai'],
  aiSetupChatSend: [1280, 830, '/app?panel=ai'],
  aiSetupChatSendPhone: [390, 844, '/app?panel=ai'],
  aiSetupKey: [1280, 830, '/app?panel=ai'],
  aiSetupKeyPhone: [390, 844, '/app?panel=ai'],
  aiSetupKeyDark: [1280, 830, '/app?panel=ai'],
  aiSetupLocal: [1280, 830, '/app?panel=ai'],
  aiSetupBrowserPhone: [390, 844, '/app?panel=ai'],
  aiSetupMini: [320, 615, '/app?panel=ai'],
  aiSetupKeyMini: [320, 615, '/app?panel=ai'],
  aiSetupMiniDark: [320, 615, '/app?panel=ai'],
  slashPlus: [1200, 820, '/app'],
  slashPicture: [1340, 855, '/app'],
  slash: [1320, 840, '/app'],
  slashPhone: [390, 844, '/app'],
  slashTop: [1240, 805, '/app'],
  slashDark: [1200, 763, '/app'],
  slashSmall: [320, 512, '/app'],
  slashTable: [1240, 805, '/app'],
  slashTableMini: [320, 610, '/app'],
  slashTableMore: [1220, 811, '/app'],
  slashTableMoreDark: [1270, 860, '/app'],
  slashTableMorePhone: [390, 844, '/app'],
  slashTableDeletePhone: [390, 844, '/app'],
  slashTableMoreMini: [320, 590, '/app'],
  slashTablePhone: [390, 844, '/app'],
  slashQuery: [1250, 830, '/app'],
  slashLink: [1320, 840, '/app'],
  slashLinkPhone: [390, 844, '/app'],
  slashFormat: [1240, 805, '/app'],
  slashFormatPhone: [390, 844, '/app'],
  slashFormatSmall: [320, 610, '/app'],
  slashFormatAI: [1240, 850, '/app'],
  slashFormatAIPhone: [390, 844, '/app'],
  slashFormatAIDark: [1380, 900, '/app'],
  slashFormatCreate: [1380, 900, '/app'],
  slashFormatBoldPhone: [390, 844, '/app'],
  slashActions: [1240, 805, '/app'],
  spring: [1440, 940, '/'],
  evening: [1440, 760, '/'],
  smallEvening: [390, 705, '/'],
  breeze: [390, 840, '/'],
  home: [1440, 920, '/'],
  library: [1440, 820, '/'],
  shelf: [1290, 790, '/'],
  shelfPhone: [390, 844, '/'],
  shelfSmall: [320, 740, '/'],
  openSource: [1320, 840, '/'],
  openSourcePhone: [390, 844, '/'],
  openSourceMini: [320, 630, '/'],
  openSourceTablet: [810, 880, '/'],
  brain: [1360, 850, '/uses/second-brain'],
  brainPhone: [390, 844, '/uses/second-brain'],
  recipeGuide: [1440, 910, '/uses/recipe-book'],
  recipeGuidePhone: [390, 844, '/uses/recipe-book'],
  reading: [1310, 890, '/uses/book-notes'],
  diary: [1340, 850, '/uses/daily-journal'],
  lesson: [1200, 820, '/uses/study-notes'],
  guidesFull: [1160, 810, '/uses/daily-notes'],
  small: [1280, 800, '/'],
  phone: [390, 844, '/'],
  tablet: [820, 1030, '/'],
  ai: [1440, 900, '/app?panel=ai'],
  scan: [1440, 900, '/app?panel=ai'],
  scanDark: [1320, 840, '/app?panel=ai'],
  proof: [1450, 900, '/app'],
  proofDark: [1320, 840, '/app'],
  proofPhone: [390, 844, '/app'],
  proofRequest: [1320, 840, '/app'],
  proofPreview: [1390, 830, '/app'],
  proofPreviewDark: [1320, 840, '/app'],
  proofPreviewPhone: [390, 844, '/app'],
  scanPhone: [390, 844, '/app?panel=ai'],
  scanOpen: [1290, 864, '/app?panel=ai'],
  scanDone: [1440, 900, '/app?panel=ai'],
  scanDoneDark: [1290, 865, '/app?panel=ai'],
  scanDonePhone: [390, 844, '/app?panel=ai'],
  attach: [1360, 880, '/app?panel=ai'],
  quiz: [1370, 880, '/app?panel=ai'],
  quizPhone: [390, 844, '/app?panel=ai'],
  aiPhone: [390, 844, '/app?panel=ai'],
  compose: [1250, 850, '/app?new=1'],
  empty: [1280, 820, '/app?new=1'],
  emptyDark: [1280, 820, '/app?new=1'],
  emptyPhone: [390, 844, '/app?new=1'],
  recipe: [1290, 900, '/app?new=1&template=recipe-book'],
  recipePhone: [390, 844, '/app?new=1&template=recipe-book'],
  entry: [1280, 820, '/app?new=1&template=daily-journal'],
  bookPhone: [390, 844, '/app?new=1&template=book-notes'],
  vault: [1140, 770, '/app?panel=notes'],
  vaultPhone: [390, 844, '/app?panel=notes'],
  vaultDark: [1070, 770, '/app?panel=notes'],
  vaultFiles: [1030, 740, '/app?panel=notes'],
  vaultCloud: [390, 844, '/app?panel=notes'],
  notes: [1360, 852, '/app?panel=notes'],
  notesPhone: [390, 844, '/app?panel=notes'],
  tagsDark: [1280, 790, '/app?panel=notes'],
  recentPhone: [390, 844, '/app?panel=notes'],
  pinned: [1440, 900, '/app?panel=notes'],
  cook: [1370, 880, '/app'],
  cookTablet: [840, 723, '/app'],
  cookMenu: [1280, 790, '/app'],
  cookDark: [1200, 780, '/app'],
  cookPrepPhone: [390, 844, '/app'],
  cookStepPhone: [390, 844, '/app'],
  cookTimerPhone: [390, 844, '/app'],
  cookFinish: [1360, 820, '/app'],
  cookMini: [320, 600, '/app'],
  aiFormFieldsPhone: [390, 844, '/app'],
  aiFormFields: [1360, 840, '/app'],
  aiFormFieldsDark: [1260, 790, '/app'],
  aiForm: [1330, 880, '/app'],
  aiFormDark: [1330, 880, '/app'],
  aiFormPhone: [390, 844, '/app'],
  aiFormListPhone: [390, 844, '/app'],
  aiFormChosen: [1330, 880, '/app'],
  aiFormChosenPhone: [390, 844, '/app'],
  aiFormReview: [1330, 880, '/app'],
  aiFormReviewPhone: [390, 844, '/app'],
  aiFormRecipeDark: [1330, 880, '/app'],
  aiFormRequest: [1330, 880, '/app'],
  commands: [1360, 860, '/app'],
  commandsAIPhone: [390, 844, '/app'],
  commandsRecipe: [1340, 850, '/app'],
  commandsGraphDark: [1280, 800, '/app'],
  commandsGrammar: [1320, 840, '/app'],
  commandsMini: [320, 600, '/app'],
  commandsDaily: [1240, 780, '/app'],
  commandsEmpty: [390, 844, '/app'],
  find: [1360, 860, '/app'],
  findDark: [1360, 830, '/app'],
  findPhone: [390, 844, '/app'],
  findFilters: [1360, 860, '/app'],
  findRecent: [1360, 860, '/app'],
  studyPhone: [390, 844, '/app?panel=study'],
  studyMini: [320, 600, '/app?panel=study'],
  studyDark: [1280, 790, '/app?panel=study'],
  studySource: [1130, 825, '/app?panel=study'],
  studyCoach: [1150, 838, '/app?panel=study'],
  studyCoachPhone: [390, 814, '/app?panel=study'],
  studyCoachDark: [1200, 820, '/app?panel=study'],
  studySchedule: [1140, 840, '/app?panel=study'],
  studyMotion: [1120, 790, '/app?panel=study'],
  studyFlip: [1150, 770, '/app?panel=study'],
  studyFlipPhone: [390, 810, '/app?panel=study'],
  studyCardPhone: [390, 810, '/app?panel=study'],
  studyQuiz: [1150, 798, '/app?panel=study'],
  studyQuizPhone: [390, 810, '/app?panel=study'],
  studyResult: [1180, 855, '/app?panel=study'],
  studyResultPhone: [390, 844, '/app?panel=study'],
  studySaved: [1150, 790, '/app?panel=study'],
  studyQuizDark: [1150, 820, '/app?panel=study'],
  studyCardDark: [1150, 820, '/app?panel=study'],
  calendarEntry: [1120, 790, '/app?panel=calendar'],
  calendarEntryPhone: [390, 810, '/app?panel=calendar'],
  calendar: [1220, 860, '/app?panel=calendar'],
  calendarPhone: [390, 844, '/app?panel=calendar'],
  calendarMini: [320, 600, '/app?panel=calendar'],
  calendarDark: [1150, 770, '/app?panel=calendar'],
  calendarApril: [1200, 820, '/app?panel=calendar'],
  calendarCompose: [1150, 820, '/app?panel=calendar'],
  calendarOptions: [1150, 820, '/app?panel=calendar'],
  study: [1440, 910, '/app?panel=study'],
  studyCard: [1320, 870, '/app?panel=study'],
  coverStudio: [1360, 911, '/app'],
  museum: [1320, 900, '/app'],
  museumPhone: [390, 844, '/app'],
  wave: [1370, 860, '/app'],
  wash: [1440, 885, '/app'],
  outline: [1350, 860, '/app'],
  outlineLong: [1350, 860, '/app'],
  outlineLongPhone: [390, 844, '/app'],
  outlineTex: [1340, 850, '/app'],
  outlineEmptyPhone: [390, 844, '/app'],
  outlineDark: [1250, 830, '/app'],
  outlinePhone: [390, 844, '/app'],
  outlineMini: [320, 610, '/app'],
  outlineSource: [1350, 860, '/app'],
  outlineLinks: [1340, 850, '/app'],
  outlineLinksPhone: [390, 844, '/app'],
  more: [1350, 840, '/app'],
  morePhone: [390, 844, '/app'],
  sync: [1320, 895, '/app?panel=sync'],
  syncToFolderReady: [1180, 800, '/app?panel=sync'],
  syncToFolderReadyPhone: [390, 844, '/app?panel=sync'],
  syncToFolderReadyDark: [1120, 790, '/app?panel=sync'],
  syncTo: [1190, 810, '/app?panel=sync'],
  syncToFolder: [1110, 784, '/app?panel=sync'],
  syncToFolderDark: [1130, 814, '/app?panel=sync'],
  syncToFolderPhone: [390, 844, '/app?panel=sync'],
  syncCloud: [1130, 815, '/app?panel=sync'],
  syncCloudPhone: [390, 844, '/app?panel=sync'],
  syncDark: [1110, 785, '/app?panel=sync'],
  syncMerge: [1150, 770, '/app?panel=sync'],
  syncMini: [320, 600, '/app?panel=sync'],
  syncPhone: [390, 844, '/app?panel=sync'],
  print: [1300, 890, '/app'],
  printPhone: [390, 844, '/app'],
  printView: [1170, 804, '/app'],
  printZoom: [1170, 804, '/app'],
  printDark: [1170, 810, '/app'],
  printViewPhone: [390, 844, '/app'],
  app: [1440, 900, '/app'],
  mobile: [390, 844, '/app'],
  dark: [1260, 820, '/app'],
  discover: [1350, 880, '/app?panel=discover'],
  discoverPhone: [390, 844, '/app?panel=discover'],
  discoverSmall: [320, 610, '/app?panel=discover'],
  discoverDark: [1260, 820, '/app?panel=discover'],
  discoverConfirm: [1320, 840, '/app?panel=discover'],
  discoverConfirmPhone: [390, 844, '/app?panel=discover'],
  discoverDone: [1230, 860, '/app?panel=discover'],
  discoverAsk: [1380, 860, '/app?panel=discover'],
  graphTrace: [1320, 840, '/app?panel=graph'],
  graphTrail: [1350, 840, '/app?panel=graph'],
  graphSearch: [1170, 800, '/app?panel=graph'],
  graphTrailDark: [1140, 770, '/app?panel=graph'],
  graphTrailPhone: [390, 844, '/app?panel=graph'],
  graphTrailMini: [320, 600, '/app?panel=graph'],
  graphTrailFar: [1130, 770, '/app?panel=graph'],
  graphTrailNext: [1100, 790, '/app?panel=graph'],
  graphTrailAI: [1230, 830, '/app?panel=graph'],
  recall: [1350, 840, '/app'],
  recallResults: [1350, 840, '/app'],
  recallPhone: [390, 844, '/app'],
  recallIntroPhone: [390, 844, '/app'],
  recallMini: [320, 600, '/app'],
  recallDark: [1150, 770, '/app'],
  recallOriginal: [1150, 770, '/app'],
  recallAnswerPhone: [390, 810, '/app'],
  recallAnswer: [1150, 770, '/app'],
  recallCollect: [1150, 770, '/app'],
  alias: [1300, 830, '/app'],
  aliasDark: [1150, 770, '/app'],
  aliasPhone: [390, 820, '/app'],
  peek: [1360, 840, '/app'],
  peekDark: [1200, 820, '/app'],
  peekPlain: [1120, 790, '/app'],
  peekAI: [1330, 850, '/app'],
  peekPhone: [390, 820, '/app'],
  graphHover: [1320, 866, '/app?panel=graph'],
  graphNearby: [1270, 860, '/app?panel=graph'],
  graphTags: [1320, 855, '/app?panel=graph'],
  graph: [1280, 820, '/app?panel=graph'],
  graphDark: [1320, 840, '/app?panel=graph'],
  graphPhone: [390, 844, '/app?panel=graph'],
  features: [1320, 940, '/#features'],
  featuresGraph: [1320, 940, '/#features'],
  featuresStudy: [1320, 940, '/#features'],
  featuresAI: [1320, 940, '/#features'],
  featuresAIPhone: [390, 844, '/#features'],
  featuresFiles: [1320, 940, '/#features'],
  featuresPhone: [390, 844, '/#features'],
  featuresGraphPhone: [390, 844, '/#features'],
  featuresFilesPhone: [390, 844, '/#features'],
  featuresGraphSmall: [320, 740, '/#features'],
  featuresSmall: [320, 740, '/#features'],
  featuresTablet: [788, 894, '/#features'],
  full: [1320, 940, '/'],
}
try {
  for (const name of process.argv.length > 2 ? process.argv.slice(2) : Object.keys(scenes)) {
    const [width, height, path] = scenes[name]
    const motion = ['spring', 'breeze', 'evening', 'smallEvening', 'studyMotion'].includes(name)
    const page = await browser.newPage({
      viewport: { width, height },
      reducedMotion: motion ? 'no-preference' : 'reduce',
      colorScheme: name === 'dark' || name.endsWith('Dark') ? 'dark' : 'light',
    })
    page.on('pageerror', (e) => console.error(name, e.message))
    page.on('console', (m) => {
      if (['warning', 'error'].includes(m.type())) console.log(name, m.text().slice(0, 240))
    })
    await page.goto(new URL(path, base).href)
    await page
      .locator(
        path.startsWith('/uses/')
          ? '.guide-intro'
          : // The tour only loads for a visitor who comes near it.
            path === '/#features'
            ? '.story-view'
            : name.startsWith('graph')
              ? '.graph-canvas'
              : name.startsWith('study')
                ? '.study-view'
                : // A first visit that came to write has no page yet, only the title to fill in.
                  path.startsWith('/app?new=1')
                  ? 'dialog.compose-note[open] input[aria-label="New note title"]:focus'
                  : '.prose',
      )
      .waitFor({ timeout: 8000 })
    const preset = new URL(path, base).searchParams.get('template')
    if (preset) assert.equal(await page.locator('#template').inputValue(), preset)
    if (name.startsWith('empty')) {
      await page.keyboard.press('Escape')
      await page.locator('dialog').waitFor({ state: 'detached', timeout: 4000 })
      // This title stands here only while the notebook holds no note at all.
      await page
        .getByRole('heading', { name: 'No notes yet', exact: true })
        .waitFor({ timeout: 4000 })
      await page.locator('.empty-work .primary:focus').waitFor({ timeout: 4000 })
    }
    await page.evaluate(async () => {
      await document.fonts.ready
      await Promise.all(
        [...document.images]
          .filter((img) => img.loading !== 'lazy' || img.complete)
          .map((img) => img.decode().catch(() => {})),
      )
    })
    if (name.startsWith('download')) {
      await page.locator('.download-row a').first().waitFor({ timeout: 4200 })
      if (name === 'downloadPrint') await page.locator('.download-row a').nth(1).hover()
      if (/Check|Hashes|Failed/.test(name))
        await page.getByRole('button', { name: 'Check a download' }).click()
      if (name.includes('Hashes')) await page.locator('.hash-list summary').click()
      if (name.includes('Failed'))
        await page.locator('.file-check input').setInputFiles({
          name: 'incomplete.exe',
          mimeType: 'application/octet-stream',
          buffer: Buffer.from('test'),
        })
      await page.locator('.edition-plate img').evaluate((img) => img.decode())
    }
    if (name.startsWith('passages')) await showPassages(page, name)
    if (name.startsWith('aiSetup')) await showConnection(page, name)
    if (name.startsWith('slash')) await showBlocks(page, name)
    if (name.startsWith('sync')) await showSync(page, name)
    if (name.startsWith('proof')) {
      page.setDefaultTimeout(4600)
      await showProof(page, name)
    }
    if (name.startsWith('calendar')) {
      page.setDefaultTimeout(4800)
      await page.locator('.calendar-agenda').waitFor()
      if (name === 'calendarApril' || name === 'calendarCompose') {
        await page.locator('.calendar [type=date]').fill('2026-04-04')
        await page.locator('.calendar-days .selected[data-date="2026-04-04"]').waitFor()
      }
      if (name === 'calendarCompose') {
        await page.getByText('Write an entry').click()
        await page.locator('#template').selectOption('daily-journal')
      }
      if (name.startsWith('calendarEntry')) {
        await page.locator('.calendar [type=date]').fill('2026-04-04')
        await page.getByText('Write an entry').click()
        await page.locator('#template').selectOption('daily-journal')
        await page.getByRole('button', { name: 'Create note', exact: true }).click()
        await page.locator('.paper .prose').getByText('One small thing I noticed').click()
        await page.keyboard.press('End')
        await page.keyboard.press('Enter')
        await page.keyboard.type(
          'I found a cherry blossom on my sleeve and pressed it between two pages on the train home.',
        )
        await page.keyboard.press('Control+Alt+d')
        await page.locator('.calendar [type=date]').fill('2026-04-04')
        await page.locator('.calendar-entry').waitFor()
        await page.locator('.calendar-when').click()
      }
      if (name === 'calendarOptions') {
        await page.getByRole('button', { name: 'Daily note settings' }).click()
        await page.getByLabel('Daily note template').selectOption('daily-journal')
      }
      await page.evaluate(async () => {
        await Promise.all(
          [...document.images]
            .filter((img) => img.loading !== 'lazy' || img.complete)
            .map((img) => img.decode().catch(() => {})),
        )
      })
    }
    if (name.startsWith('recall')) {
      page.setDefaultTimeout(4400)
      await page.keyboard.press('Control+Shift+j')
      const box = page.getByLabel('Ask your vault', { exact: true })
      await box.waitFor()
      if (!['recall', 'recallIntroPhone'].includes(name)) {
        await box.fill('What did I plan for Kyoto and my camera?')
        await box.press('Enter')
        await page.locator('.recall-excerpt').first().waitFor()
        if (name.startsWith('recallAnswer') || name === 'recallOriginal') {
          await page.getByRole('button', { name: 'Connect AI', exact: true }).click()
          await page.getByRole('button', { name: 'Use connection' }).click()
          await page.getByRole('button', { name: 'Prepare prompt' }).click()
          await page
            .getByLabel('Chat reply')
            .fill(
              'Take a slow photo walk through Kyoto. [2] Pack the small camera, a roll of Portra 400 and a pocket notebook. [1]\n\nDon’t forget comfortable shoes and a rain jacket. [3]',
            )
          await page.getByRole('button', { name: 'Review reply' }).click()
          await page.locator('.source-marker').nth(1).click()
          if (name === 'recallOriginal')
            await page.getByRole('button', { name: 'Read in context' }).click()
        }
        if (name === 'recallCollect') {
          await page.getByLabel('Use passages for').selectOption('collect')
          await page.getByRole('button', { name: 'Review note' }).click()
        }
      }
    }
    if (name.startsWith('alias')) {
      page.setDefaultTimeout(4100)
      const input = await (async (p, phrase = 'the only sound is water') => {
        const prose = p.locator('.paper .prose')
        await prose.evaluate((el, value) => {
          el.focus()
          const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
          let n
          while ((n = walk.nextNode())) {
            const start = n.textContent.indexOf(value)
            if (start < 0) continue
            const range = document.createRange()
            range.setStart(n, start)
            range.setEnd(n, start + value.length)
            const sel = getSelection()
            sel.removeAllRanges()
            sel.addRange(range)
            return
          }
          throw Error('missing phrase')
        }, phrase)
        await p.getByRole('button', { name: 'Link selection to note' }).waitFor()
        await p.keyboard.press('Control+Shift+k')
        const input = p.getByLabel('Choose a linked note')
        await input.waitFor()
        return input
      })(page, 'the small camera')
      await input.fill('Travel')
      await input.press('ArrowDown')
    }
    if (name.startsWith('peek')) {
      page.setDefaultTimeout(3800)
      const link = page.getByRole('link', {
        name: name === 'peekPlain' ? 'Packing list' : 'Travel photography',
        exact: true,
      })
      if (name === 'peekPhone' || name === 'peekDark') {
        await link.evaluate((el) => {
          el.closest('.prose').focus()
          const range = document.createRange()
          range.setStart(el.firstChild, 2)
          range.collapse(true)
          const selection = window.getSelection()
          selection.removeAllRanges()
          selection.addRange(range)
        })
        await page.locator('.wiki-punctuation').first().waitFor()
        await page.keyboard.press('Alt+Enter')
      } else await link.hover()
      await page.getByRole('dialog', { name: 'Note preview' }).waitFor()
      if (name === 'peekAI') {
        await page.getByRole('button', { name: 'Ask about both' }).click()
        await page.getByLabel('AI instructions').waitFor()
      }
    }
    if (name.startsWith('print')) {
      page.setDefaultTimeout(4100)
      await page.keyboard.press('Control+Shift+m')
      await page.getByLabel('New note title').fill('Drawing water')
      await page.getByRole('button', { name: 'Create note', exact: true }).click()
      const prose = page.locator('.paper .prose')
      await prose.click()
      await page.keyboard.insertText(
        'Follow the foam. Each white tip repeats the curve of the whole wave. In the gap below it, a very small mountain.',
      )
      await page.keyboard.press('Enter')
      const choose = async (id, label) => {
        await page.getByLabel('Insert images').setInputFiles({
          name: label + '.webp',
          mimeType: 'image/webp',
          buffer: await readFile('public/art/' + id + '.webp'),
        })
        await page.locator('.prose .embedded-picture').last().scrollIntoViewIfNeeded()
        await page.getByLabel('View ' + label, { exact: true }).waitFor()
      }
      await choose('great-wave', 'Under the Wave off Kanagawa')
      if (name.includes('View') || name.includes('Zoom')) {
        await page.keyboard.press('Control+End')
        await page.keyboard.press('Enter')
        await page.keyboard.insertText('Water again. What changes if we take the horizon out?')
        await page.keyboard.press('Enter')
        await choose('lilies', 'Water Lilies')
        await page.locator('.prose .embedded-picture.loaded').first().click()
        await page.locator('.image-dialog img').waitFor()
        if (name === 'printZoom') await page.getByLabel('Zoom in', { exact: true }).click()
      }
      await page.mouse.move(4, 4)
      if (!name.includes('View') && !name.includes('Zoom')) {
        await page.keyboard.press('Escape')
        await page.locator('.document-scroll').evaluate((el) => (el.scrollTop = 0))
        await page.locator('.prose').evaluate((el) => el.blur())
        await page.waitForTimeout(500)
      }
    }
    if (name.startsWith('vault')) {
      await page.locator('.vault-switch').click()
      await page.mouse.move(1, 1)
      if (name === 'vaultFiles') await page.getByRole('button', { name: 'Import & backup' }).click()
      if (name === 'vaultCloud')
        await page.getByRole('button', { name: 'Cloud', exact: true }).click()
      await page.mouse.move(1, 1)
    }
    if (name === 'tagsDark') {
      await page.locator('.index-view').click()
      await page.getByRole('button', { name: 'Tags', exact: true }).click()
      await page.locator('.tag-row').filter({ hasText: 'travel' }).click()
    }
    if (name === 'recentPhone') {
      await page.locator('.index-view').click()
      await page.getByRole('button', { name: 'Recent', exact: true }).click()
    }
    if (name.startsWith('aiForm')) await showForm(page, name, width)
    if (name.startsWith('cook')) await showCook(page, name, width)
    if (name.startsWith('commands')) {
      await page.keyboard.press('Control+p')
      const box = page.getByLabel('Search commands')
      await box.waitFor({ timeout: 4000 })
      const q = {
        commandsAIPhone: 'AI',
        commandsRecipe: 'recipe',
        commandsGraphDark: 'graph',
        commandsGrammar: 'grammar',
        commandsDaily: 'today',
        commandsEmpty: 'Kansai',
      }[name]
      if (q) await box.fill(q)
    }
    if (name.startsWith('find')) {
      await page.keyboard.press('Control+k')
      if (name === 'findFilters')
        await page.getByRole('button', { name: 'Search filters', exact: true }).click()
      else if (name !== 'findRecent')
        await page
          .getByLabel('Search notes')
          .fill(name === 'findDark' ? 'in:Travel #japan' : 'camera')
    }
    if (name.startsWith('features')) {
      const area = page.locator('#features')
      await area.evaluate((n) => n.scrollIntoView({ block: 'center', behavior: 'instant' }))
      const [, label] =
        Object.entries({
          Graph: 'Connect your notes',
          Files: 'Keep your files',
          Study: 'Remember what you wrote',
          AI: 'Ask AI when you want to',
        }).find(([part]) => name.includes(part)) ?? []
      if (label) await area.locator('.story-index button').filter({ hasText: label }).click()
      await area
        .locator('.story-plate img')
        .evaluateAll((imgs) => Promise.all(imgs.map((img) => img.decode())))
      await area.evaluate((n) => n.scrollIntoView({ block: 'center', behavior: 'instant' }))
    }
    if (name.startsWith('shelf') || name === 'library' || name.startsWith('openSource')) {
      await page
        .locator(name.startsWith('openSource') ? '.open-source' : '.library')
        .evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
      if (name.startsWith('shelf'))
        await page
          .getByRole('button', { name: name === 'shelf' ? 'Journal' : 'Recipes', exact: true })
          .click()
      await page.mouse.move(1, 1)
      await page.waitForTimeout(320)
      if (!name.startsWith('openSource'))
        await page.locator('.library h2').evaluate((el) =>
          window.scrollBy({
            top: el.getBoundingClientRect().top - Math.round(innerHeight * 0.135),
            behavior: 'instant',
          }),
        )
      await page.waitForTimeout(240)
    }
    if (['ai', 'aiPhone', 'scan'].includes(name))
      await page.locator('.sparks article').first().waitFor()
    if (['coverStudio', 'museum', 'museumPhone', 'wave', 'wash'].includes(name)) {
      await page.locator('.note-cover').click()
      if (name.startsWith('museum') || name === 'wave')
        await page.getByRole('button', { name: 'Museum', exact: true }).click()
      if (['wave', 'wash'].includes(name)) {
        await page
          .getByText(name === 'wash' ? 'Aurora' : 'The Great Wave', { exact: true })
          .first()
          .click()
        await page.getByRole('button', { name: 'Use cover' }).click()
        if (name === 'wave') await page.locator('.wash-cover img').evaluate((img) => img.decode())
      }
      await page.waitForTimeout(360)
    }
    if (name.startsWith('discover')) {
      page.setDefaultTimeout(4500)
      await page.locator('.related-spread').waitFor()
      if (name.includes('Confirm') || name === 'discoverDone') {
        await page.getByRole('button', { name: 'Link notes', exact: true }).click()
        await page.getByLabel('Link placement').selectOption('inline')
      }
      if (name === 'discoverDone')
        await page.getByRole('button', { name: 'Apply link', exact: true }).click()
      if (name === 'discoverAsk') {
        await page.getByRole('button', { name: 'Ask about both', exact: true }).click()
        await page.getByRole('button', { name: 'Remove Evening walk' }).waitFor()
      }
    }
    if (name.startsWith('graphTr')) {
      page.setDefaultTimeout(4000)
      await page.getByRole('button', { name: 'Paths', exact: true }).click()
      if (name === 'graphTrailFar') {
        await page
          .getByRole('button', { name: 'Change start from Kyoto in spring', exact: true })
          .click()
        await page.getByRole('button', { name: 'Start at Japanese phrases', exact: true }).click()
      }
      const dest = page.getByRole('button', {
        name: 'Trace to ' + (name === 'graphTrailDark' ? 'Morning pages' : 'Evening walk'),
        exact: true,
      })
      if (name === 'graphTrace') await dest.hover()
      else {
        await dest.click()
        await page.locator('.trail-caption').waitFor()
        if (name === 'graphTrailNext') await page.getByRole('button', { name: 'Next link' }).click()
        if (name === 'graphTrailAI') {
          await page.getByText('Connect with AI').click()
          await page.getByLabel('AI instructions').waitFor()
        }
      }
    }
    if (name === 'graphSearch') await page.getByLabel('Find in graph').fill('#travel')
    if (name === 'graphHover') await page.getByLabel('Open Travel photography').hover()
    if (name === 'graphTags') await page.getByRole('button', { name: 'Tags', exact: true }).click()
    if (name === 'graphNearby') await page.getByRole('button', { name: 'This note' }).click()
    if (name.startsWith('outlineLong')) {
      const diary = [
        '## A room above the river',
        'From the futon I could tell it had rained. The first bicycles made a soft tearing sound as they passed under the window.',
        '### Before breakfast',
        'A pencil, a roll of film and a handful of coins. Everything else on my [[Packing list]] stayed on the windowsill.',
        'A woman in a yellow apron came out of the bakery with a shallow bowl. She fed three cats, one at a time.',
        '## Walking without a map',
        'For the first hour I followed the river north. Every few minutes a heron drew its legs up into its belly and carried on ahead of me.',
        '### The first turn',
        'At the stone bridge I put the map away. One rule for the rest of the morning: turn whenever I hear something I can’t place.',
        'The first sound was a bell. I found it outside a bicycle shop, hanging from a string beside the door.',
        '> Remember the sound before taking the photograph.',
        '### An open window',
        'On the second floor of a narrow house, someone was practising the same four notes on a piano. I waited across the road for the fifth.',
        '## The canal at noon',
        'A bench under the cherry trees. Two schoolchildren in identical caps were trying to catch petals on their sleeves.',
        '### Light on water',
        'The photographs in [[Travel photography]] are all too still. Next time I want to leave the shutter open just long enough for the water to move.',
        '### A roll of film',
        'Six frames left. I used the first four on the same pair of swallows above a row of blue roofs.',
        '## Back by the river',
        'By dusk the water had turned the colour of the paper in this notebook. I left the last two frames for tomorrow.',
      ]
      await page.keyboard.press('Control+Shift+e')
      await page.locator('.paper textarea.source').fill(diary.join('\n\n'))
      await page.keyboard.press('Control+Shift+e')
      await page.locator('.paper .prose').waitFor()
    }
    if (name === 'outlineTex' || name === 'outlineEmptyPhone') {
      await page.keyboard.press('Control+Shift+m')
      await page
        .getByLabel('New note title')
        .fill(name === 'outlineTex' ? 'A study of sound' : 'Field notes')
      if (name === 'outlineTex') {
        await page.getByLabel('File format').selectOption('.tex')
        await page.getByRole('button', { name: 'Create document', exact: true }).click()
        await page
          .getByLabel('LaTeX source', { exact: true })
          .fill(
            [
              '\\documentclass{article}',
              '\\usepackage{amsmath}',
              '\\begin{document}',
              '\\section{A vibrating string}',
              'We pluck the string once and listen as the sound fades.',
              '\\subsection{The wave equation}',
              'Write $u(x,t)$ for the displacement at position $x$ and time $t$.',
              '\\[\\frac{\\partial^2 u}{\\partial t^2}=c^2\\frac{\\partial^2 u}{\\partial x^2}\\]',
              '\\subsection{Boundary conditions}',
              'Both ends of the string stay fixed.',
              '\\section{Harmonics}',
              'For a string of length $L$, the possible frequencies are',
              '\\[ f_n=\\frac{nc}{2L},\\quad n=1,2,\\ldots \\]',
              '\\end{document}',
            ].join('\n\n'),
          )
      } else {
        await page.getByRole('button', { name: 'Create note', exact: true }).click()
        await page.locator('.paper .prose').waitFor()
      }
    }
    if (name.startsWith('more') || name.startsWith('outline')) {
      if (name === 'outlineSource') await page.keyboard.press('Control+Shift+e')
      const shortcut = /^outline(Long|Tex|Empty)/.test(name)
      if (!shortcut) await page.getByLabel('Note options').click()
      if (name.startsWith('outline')) {
        if (shortcut) await page.keyboard.press('Control+Alt+o')
        else await page.getByLabel('Outline and backlinks').click()
        await page.locator('.outline').waitFor({ timeout: 3800 })
        if (name === 'outlineLong' || name === 'outlineTex')
          await page
            .getByRole('navigation', { name: 'On this page' })
            .getByRole('button', { name: name === 'outlineLong' ? 'The first turn' : 'Harmonics' })
            .click()
        if (name.startsWith('outlineLinks'))
          await page.locator('.outline-switch button').last().click()
      }
    }
    if (name === 'attach') {
      await page.getByLabel('Attach notes').click()
      await page.locator('.attach-notes button').nth(1).click()
      await page.locator('.attach-notes button').nth(2).click()
    }
    if (name.startsWith('quiz')) {
      await page.getByRole('button', { name: 'Commands', exact: true }).click()
      await page.getByText('Generate a quiz', { exact: true }).click()
      await page.getByText('Create practice set', { exact: true }).click()
      await page.locator('.ai-deck').waitFor({ timeout: 5000 })
    }
    if (name.startsWith('scan')) {
      await page.getByRole('button', { name: 'Commands', exact: true }).click()
      await page.getByText('Find connections', { exact: true }).click()
      if (name === 'scanOpen') await page.getByLabel('AI instructions').fill('Hōnen-in, Portra 400')
      await page.getByText('Find keywords', { exact: true }).click()
      await page.locator('.term-list').waitFor({ timeout: 5000 })
      await page
        .locator('.term')
        .nth(name === 'scan' ? 2 : 1)
        .hover()
      await page.mouse.move(900, 170)
      if (name === 'scanOpen') await page.locator('.term summary').first().click()
      if (name.startsWith('scanDone')) {
        await page.getByRole('button', { name: 'Create and link 4 notes' }).click()
        await page.locator('.connected-list').waitFor({ timeout: 4000 })
      }
    }
    if (name === 'recipe' || name === 'recipePhone') {
      await page.getByLabel('New note title').fill('Spaghetti al limone')
      await page.getByLabel('Servings', { exact: true }).fill('2')
      await page.getByLabel('Time needed', { exact: true }).fill('15 min')
      await page.getByLabel('New note title').focus()
    }
    if (name.startsWith('study')) await page.locator('.study-library').waitFor()
    if (name === 'studySchedule')
      await page.getByRole('button', { name: 'Review schedule' }).click()
    if (/^study(Card|Flip)/.test(name)) {
      await page.locator('.deck-row').first().getByRole('button').first().click()
      if (name.startsWith('studyFlip'))
        await page.getByRole('button', { name: /Show answer/ }).click()
    }
    if (/^study(Quiz|Result|Saved)/.test(name)) {
      await page.locator('.deck-row').last().getByRole('button').first().click()
      await page.locator('.choice').first().click()
      if (!name.startsWith('studyQuiz')) {
        await page.locator('.explanation button').click()
        await page.locator('.choice').nth(2).click()
        await page.locator('.explanation button').click()
        await page.locator('.choice').first().click()
        await page.locator('.explanation button').click()
        if (name === 'studySaved') await page.getByText('Done', { exact: true }).click()
      }
    }
    if (/^study(Source|Coach)/.test(name)) {
      page.setDefaultTimeout(5200)
      await page.locator('.deck-start').last().click()
      await page.locator('.choice').first().click()
      if (name === 'studySource') {
        await page.locator('.study-source').click()
        await page.locator('.reading-print img').waitFor()
      } else {
        await page.locator('.study-explain').click()
        await page.locator('.help-passage').waitFor()
        if (!name.endsWith('Phone')) await page.getByLabel('Include passage').check()
      }
    }
    if (motion) {
      if (name.toLowerCase().includes('evening'))
        await page.evaluate(() =>
          window.scrollTo({ top: document.body.scrollHeight, behavior: 'instant' }),
        )
      await page.mouse.move(width * 0.82, height * 0.45)
      await page.waitForTimeout(2100)
    }
    if (name === 'full')
      await page.evaluate(() =>
        document
          .querySelectorAll('.features')
          .forEach((el) => el.classList.replace('waiting', 'visible')),
      )
    await page.waitForTimeout(140)
    await page.screenshot({
      path: 'artifacts/screens/' + name + '.png',
      fullPage: name === 'full' || name === 'guidesFull',
      animations: 'disabled',
    })
    console.log(
      name,
      await page.evaluate(() => ({
        xOverflow: document.body.scrollWidth - innerWidth,
        body: document.querySelector('.prose')?.textContent?.slice(0, 28),
        top: document.querySelector('.note-title')?.getBoundingClientRect().top,
      })),
    )
    await page.close()
  }
} finally {
  await browser.close()
  if (host) await host.close()
}
