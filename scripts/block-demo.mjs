export async function showBlocks(page, name) {
  page.setDefaultTimeout(4500)
  const first = page.locator('.prose > p').first()
  await first.click()
  if (name.includes('Plus')) {
    await first.hover()
    await page.getByLabel('Add a block below').click()
    await page.getByLabel('Find a block').waitFor()
    return
  }
  if (name.includes('Actions')) {
    await first.hover()
    await page.getByLabel('Block actions · Drag to move').click()
    await page.locator('.block-actions').waitFor()
    return
  }
  await page.mouse.move(4, 412)
  await page.waitForTimeout(300)
  await first.evaluate((el) => {
    const sel = getSelection(),
      range = document.createRange()
    range.selectNodeContents(el)
    range.collapse(true)
    sel.removeAllRanges()
    sel.addRange(range)
  })
  await page.waitForTimeout(90)
  if (name.includes('Format')) {
    await first.evaluate((el) => {
      const range = document.createRange(),
        sel = getSelection()
      range.setStart(el.firstChild, 0)
      range.setEnd(el.firstChild, el.firstChild.textContent.indexOf('.') + 1)
      sel.removeAllRanges()
      sel.addRange(range)
    })
    await page.locator('.format-menu').waitFor()
    if (name.includes('Clipping')) {
      await page.getByRole('button', { name: 'Save passage as note' }).click()
      const modal = page.getByRole('dialog', { name: 'Save a passage' })
      await modal.waitFor()
      if (!name.endsWith('Mini')) {
        await modal.getByLabel('Passage title').fill('Before Kyoto wakes')
        await modal
          .getByLabel('Your thoughts')
          .fill('Walk the canal at first light. Take the small camera and leave the phone at home.')
        if (name.includes('New') || name.includes('Saved') || name.includes('Jump')) {
          await modal.getByLabel('Save to').selectOption(':new')
          await modal.getByLabel('New folder path').fill('Travel/Passages')
        }
        if (name.includes('Saved') || name.includes('Jump')) {
          await modal.getByRole('button', { name: 'Save passage', exact: true }).click()
          await page.locator('.show-clipping').click()
          await page.locator('.wiki-link').first().waitFor()
          if (name.includes('Jump')) {
            await page.locator('.wiki-link').first().click()
            await page.locator('.note-cover').first().waitFor()
          }
        }
      }
      return
    }
    if (name.includes('Bold')) await page.getByRole('button', { name: 'Bold', exact: true }).click()
    if (name.includes('AI') || name.includes('Create')) {
      await page.getByRole('button', { name: 'AI actions for selection' }).click()
      await page.locator('.format-choices').waitFor()
      if (name.includes('Create')) {
        await page.getByRole('menuitem', { name: 'Create a note' }).click()
        await page.getByLabel('AI instructions').waitFor()
      }
    }
    return
  }
  if (name !== 'slashTop') {
    await first.evaluate((el) => {
      const sel = getSelection(),
        range = document.createRange()
      range.selectNodeContents(el)
      range.collapse(false)
      sel.removeAllRanges()
      sel.addRange(range)
    })
    await page.waitForTimeout(100)
    await page.keyboard.press('Enter')
  }
  await page.keyboard.type(
    name.includes('Link')
      ? '[['
      : name.includes('Table')
        ? '/table'
        : name.includes('Query')
          ? '/task'
          : '/',
  )
  await page.locator('.suggestions').waitFor()
  if (name.includes('Table')) {
    await page.keyboard.press('Enter')
    await page.locator('.prose table').waitFor()
    await page.keyboard.type('Book')
    await page.keyboard.press('Tab')
    await page.keyboard.type('Author')
    await page.keyboard.press('Tab')
    await page.keyboard.type('Read')
    await page.keyboard.press('Tab')
    await page.keyboard.type('Kitchen')
    await page.keyboard.press('Tab')
    await page.keyboard.type('Banana Yoshimoto')
    await page.keyboard.press('Tab')
    await page.keyboard.type('March')
    await page.keyboard.press('Tab')
    await page.keyboard.type('Snow Country')
    await page.keyboard.press('Tab')
    await page.keyboard.type('Yasunari Kawabata')
    await page.keyboard.press('Tab')
    await page.keyboard.type('April')
    if (name.includes('More') || name.includes('Delete')) {
      await page.locator('.table-address').click()
      await page.locator('.table-settings').waitFor()
      if (name.includes('Delete'))
        await page.getByRole('button', { name: 'Remove column C' }).click()
    }
    return
  }
  if (name.endsWith('Picture')) await page.getByRole('gridcell', { name: 'Image' }).hover()
  if (name.endsWith('Dark')) for (let i = 0; i < 7; i++) await page.keyboard.press('ArrowDown')
}
