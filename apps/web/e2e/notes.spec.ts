import { expect } from '@playwright/test'
import { message, openDay, sheet, undo } from './day.ts'
import { button, names, onServer, openNotes, row, search, startNote, startWith, text, title } from './notes.ts'
import { test } from './test.ts'
import { forgetCopy, onTwin, plugIn, unplug } from './twin.ts'

test.use({ timezoneId: 'UTC' })

test('a note is written without any button to save it', { tag: '@safari' }, async ({ page }) => {
  await openNotes(page)
  await startNote(page)
  await page.keyboard.type('Garden')
  await page.keyboard.press('Enter')
  await expect(text(page)).toBeFocused()
  await page.keyboard.type('Plant the beans')
  await page.keyboard.press('Enter')
  await page.keyboard.type('Water them')

  // It stands in the list, right below the pinned one, and the server has all of it.
  await expect.poll(() => names(page)).toEqual(expect.arrayContaining(['Garden']))
  expect((await names(page)).slice(0, 3)).toEqual(['Books to read', 'Garden', 'Weekend at the lake'])
  await expect(row(page, 'Garden')).toContainText('Plant the beans, Water them')
  await expect.poll(async () => (await onServer(page, 'Garden'))?.plain).toBe('Plant the beans\nWater them')

  await forgetCopy(page)
  await page.reload()
  await expect(title(page)).toHaveValue('Garden')
  await expect(text(page).locator('p')).toHaveText(['Plant the beans', 'Water them'])
})

for (const place of ['title', 'text'] as const) {
  test(`the last letters in the ${place} are there after a reload, also without a connection`, { tag: '@safari' }, async ({ page }) => {
    await openNotes(page)
    await row(page, 'Songs').click()
    const field = place === 'title' ? title(page) : text(page).locator('p').last()
    const words = () => (place === 'title' ? title(page).inputValue() : field.innerText())
    const before = await words()
    await field.click()
    await page.keyboard.press('End')
    await page.keyboard.type(' and mo')
    await page.reload()
    await expect.poll(words).toBe(`${before} and mo`)

    await unplug(page)
    await field.click()
    await page.keyboard.press('End')
    await page.keyboard.type('re of th')
    await page.reload()
    await expect.poll(words).toBe(`${before} and more of th`)

    await plugIn(page)
    await expect.poll(async () => JSON.stringify([(await onServer(page, 'Songs to learn'))?.plain, (await onServer(page, 'Songs to learn and more of th'))?.title])).toContain('and more of th')
  })
}

test('a tab that is closed in the middle of a word loses nothing', { tag: '@safari' }, async ({ page, context }) => {
  await openNotes(page)
  const tab = await context.newPage()
  await openNotes(tab)
  await startNote(tab)
  await tab.keyboard.type('Letter to')
  await tab.keyboard.press('Enter')
  await tab.keyboard.type('Dear fri')
  const closed = tab.waitForEvent('close')
  await tab.close({ runBeforeUnload: true })
  await closed
  await row(page, 'Letter to').click()
  await expect(text(page)).toHaveText('Dear fri')
})

test('leaving the note or the page keeps the last letters too', async ({ page }) => {
  await openNotes(page)
  await startNote(page)
  await page.keyboard.type('One')
  await row(page, 'Songs').click()
  await expect(title(page)).toHaveValue('Songs to learn')
  await text(page).locator('p').last().click()
  await page.keyboard.press('End')
  await page.keyboard.type(', twice')
  await page.getByRole('link', { name: 'Today', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Rings' })).toBeVisible()
  await page.getByRole('link', { name: 'Notes', exact: true }).click()
  await expect(row(page, 'One')).toBeVisible()
  await row(page, 'Songs').click()
  await expect(text(page).locator('p').last()).toHaveText('A birthday song, twice')
})

test('a note that is only opened stays as it is', async ({ page }) => {
  await openNotes(page)
  await expect.poll(() => onTwin(page, 'notes')).toHaveLength(7)
  const before = await onTwin(page, 'notes')
  for (const name of ['Weekend', 'Books', 'Tomato', 'Songs']) {
    await row(page, name).click()
    await expect(title(page)).toHaveValue(new RegExp(`^${name}`))
    await text(page).click()
    await page.keyboard.press('End')
  }
  // Longer than it takes until something typed is saved.
  await page.waitForTimeout(1000)
  expect(await onTwin(page, 'notes')).toEqual(before)
})

test('a new note that stays empty is nowhere', async ({ page }) => {
  await openNotes(page)
  const before = await names(page)
  await startNote(page)
  await page.keyboard.type('   ')
  await row(page, 'Songs').click()
  await expect(title(page)).toHaveValue('Songs to learn')
  expect(await names(page)).toEqual(before)
})

test('Ctrl+Z belongs to the text while the keys are in it, and outside it takes back the last step', async ({ page }) => {
  await openNotes(page)
  await row(page, 'Songs').click()
  const last = text(page).locator('p').last()
  await last.click()
  await page.keyboard.press('End')
  await page.keyboard.type(' for you')
  await expect(last).toHaveText('A birthday song for you')
  await page.keyboard.press('Control+z')
  await expect(last).toHaveText('A birthday song')
  await expect(message(page)).toHaveText('')

  await page.keyboard.type('!')
  await expect.poll(async () => (await onServer(page, 'Songs to learn'))?.plain).toMatch(/song!$/)
  await search(page).blur()
  await page.getByRole('heading', { name: 'Notes', exact: true }).click()
  await page.keyboard.press('Control+z')
  await expect(message(page)).toContainText('Undone: Songs to learn written')
  await expect(last).toHaveText('A birthday song')
  // What was taken back there can still be brought back in the text.
  await last.click()
  await page.keyboard.press('Control+z')
  await expect(last).toHaveText('A birthday song!')
})

test('what another tab writes shows here, and the words of both stay', async ({ page, context }) => {
  await openNotes(page)
  await row(page, 'Songs').click()
  const tab = await context.newPage()
  await openNotes(tab)
  await row(tab, 'Songs').click()
  await text(tab).locator('p').last().click()
  await tab.keyboard.press('End')
  await tab.keyboard.press('Enter')
  await tab.keyboard.type('The one from the film')
  await expect(text(page).locator('li')).toHaveCount(4)
  await text(page).locator('p').first().click()
  await page.keyboard.press('End')
  await page.keyboard.type(', slowly')
  await expect(text(tab).locator('p')).toHaveText([
    'The slow one with four chords, slowly',
    'Something with a capo',
    'A birthday song',
    'The one from the film',
  ])
})

test('headings, lists and lines to tick', { tag: '@safari' }, async ({ page }) => {
  await openNotes(page)
  await startNote(page)
  await page.keyboard.type('Party')
  await page.keyboard.press('Enter')
  await page.keyboard.type('# Food')
  await page.keyboard.press('Enter')
  await button(page, 'Checklist').click()
  await page.keyboard.type('Bread')
  await page.keyboard.press('Enter')
  await page.keyboard.type('Cheese')
  await expect(text(page).getByRole('heading', { name: 'Food' })).toBeVisible()
  await expect(button(page, 'Checklist')).toHaveAttribute('aria-pressed', 'true')
  await text(page).getByRole('checkbox', { name: 'Bread' }).click()
  await expect.poll(async () => JSON.stringify((await onServer(page, 'Party'))?.body)).toContain('"checked":true')
  await page.reload()
  await expect(text(page).getByRole('checkbox', { name: 'Bread' })).toBeChecked()
  await expect(text(page).getByRole('checkbox', { name: 'Cheese' })).not.toBeChecked()
})

test('a pinned note stands first', async ({ page }) => {
  await openNotes(page)
  await row(page, 'What went well').click()
  await button(page, 'Pin').click()
  await expect.poll(async () => (await names(page)).slice(0, 2)).toEqual(['Books to read', 'What went well in August'])
  await button(page, 'Unpin').click()
  await expect.poll(async () => (await names(page)).at(-1)).toBe('What went well in August')
})

test('a removed note comes back with all its words', async ({ page }) => {
  await openNotes(page)
  await row(page, 'Songs').click()
  await text(page).locator('p').last().click()
  await page.keyboard.press('End')
  await page.keyboard.type(' in C')
  await button(page, 'Remove').click()
  await expect(message(page)).toContainText('Songs to learn removed')
  await expect(row(page, 'Songs')).toHaveCount(0)
  await expect(text(page)).toHaveCount(0)
  await undo(page)
  await expect(text(page).locator('p').last()).toHaveText('A birthday song in C')
  await expect(row(page, 'Songs')).toBeVisible()
})

test('a note is linked to a day, and that day leads to it', { tag: '@safari' }, async ({ page }) => {
  await openNotes(page)
  // Also before it has a word.
  await startNote(page)
  await button(page, 'Link to a day').click()
  await sheet(page).getByRole('radio', { name: /^Friday, 10/ }).click()
  await sheet(page).getByRole('button', { name: 'OK' }).click()
  await expect(button(page, 'today')).toBeVisible()
  await title(page).click()
  await page.keyboard.type('Before the call')
  await expect(row(page, 'Before the call')).toContainText('today')

  await page.getByRole('link', { name: 'Today', exact: true }).click()
  const notes = page.getByRole('list', { name: 'Notes of this day' })
  await expect(notes.getByRole('link')).toHaveText(['Before the call'])
  await page.getByRole('radiogroup', { name: 'Open day' }).getByRole('radio', { name: /^Saturday, 11/ }).click()
  await notes.getByRole('link', { name: 'Weekend at the lake' }).click()
  await expect(title(page)).toHaveValue('Weekend at the lake')

  await button(page, 'tomorrow').click()
  await sheet(page).getByRole('button', { name: 'No day' }).click()
  await expect(button(page, 'Link to a day')).toBeVisible()
  await openDay(page, { path: '/?day=2027-09-11' })
  await expect(notes).toHaveCount(0)
})

test('the keys alone find and open a note', async ({ page }) => {
  await openNotes(page)
  await search(page).focus()
  await page.keyboard.type('tea')
  await expect.poll(() => names(page)).toEqual(['Books to read'])
  await expect(page.locator('.note-row mark')).toHaveText('tea')
  await page.keyboard.press('Enter')
  await expect(title(page)).toHaveValue('Books to read')

  await search(page).fill('')
  // The list follows a moment after the field. The keys of a test are faster than that, a hand is not.
  await expect.poll(() => names(page)).toHaveLength(7)
  await search(page).press('ArrowDown')
  await expect(row(page, 'Books')).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(title(page)).toHaveValue('Weekend at the lake')
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('ArrowUp')
  await expect(search(page)).toBeFocused()
  await search(page).fill('nothing like this')
  await expect(page.getByText('Nothing found.')).toBeVisible()
})

test('Ctrl+K finds a note by a word in it, and begins a new one', async ({ page }) => {
  await openDay(page)
  const box = page.getByRole('combobox', { name: 'Find or add' })
  await page.keyboard.press('Control+k')
  await box.fill('garlic')
  await expect(page.getByRole('group', { name: 'Notes' }).getByRole('option')).toHaveText([/^Tomato soup that worked\s*Wed 8 Sep$/])
  await page.keyboard.press('Enter')
  await expect(title(page)).toHaveValue('Tomato soup that worked')

  await page.keyboard.press('Control+k')
  await box.fill('new note')
  await page.keyboard.press('Enter')
  await expect(title(page)).toHaveValue('')
  await expect(title(page)).toBeFocused()
  await page.keyboard.type('Found quickly')
  await expect(row(page, 'Found quickly')).toBeVisible()
  await expect(title(page)).toBeFocused()
})

/** The computers of GitHub are much slower than the laptop. */
const LIMIT = process.env.CI ? 250 : 100

test('1,000 notes are searched while typing', async ({ page }) => {
  test.setTimeout(60_000)
  const filler = 'Some words about a day at the sea, with tea, a good book and a long walk home. '.repeat(12)
  await startWith(page, Array.from({ length: 1000 }, (_, i) => ({ title: `Note ${i}`, plain: `${filler}Number ${i} über` })))
  await openNotes(page)
  await expect(page.locator('.note-row')).toHaveCount(40)
  await search(page).click()
  // From the key to the picture with its letter. What comes with the very first one is not part of it.
  await page.evaluate(() => {
    const times: number[] = []
    Object.assign(window, { times })
    new PerformanceObserver((list) => {
      for (const { name, duration } of list.getEntries()) if (name === 'keydown') times.push(duration)
    }).observe({ type: 'event', durationThreshold: 16 } as PerformanceObserverInit)
  })
  await page.keyboard.type('number 77 uber', { delay: 60 })
  await expect(page.locator('.note-row')).toHaveCount(19)
  await expect(page.locator('.note-row').first()).toContainText('Number 77')
  const times = await page.evaluate(() => (window as unknown as { times: number[] }).times)
  test.info().annotations.push({ type: 'letters', description: `${times.join(' ')} ms` })
  expect(times.toSorted((a, b) => a - b)[Math.floor(times.length / 2)] ?? 0).toBeLessThan(LIMIT)

  // The whole list is there, a part at a time.
  await search(page).fill('')
  await expect(page.locator('.note-row')).toHaveCount(40)
  await page.locator('.note-rows').evaluate((rows) => rows.scrollTo({ top: rows.scrollHeight, behavior: 'instant' }))
  await expect.poll(() => page.locator('.note-row').count()).toBeGreaterThan(40)
})
