import { COLORS } from '@lifemaxxxing/core'
import { expect, type Locator } from '@playwright/test'
import { enter, goTo, layer, main, step, steps } from './checkin.ts'
import { weakText } from './contrast.ts'
import { openDay } from './day.ts'
import { still } from './still.ts'
import { test } from './test.ts'

// How both check-ins look: in all colors, on a phone, and with less motion.

test.use({ timezoneId: 'UTC' })

test.describe('contrast', () => {
  test.describe.configure({ timeout: 40_000 })

  for (const { key: color, name } of COLORS) {
    test(`all words of both check-ins can be read in ${name}`, async ({ page }) => {
      await page.addInitScript((look) => localStorage.setItem('look', JSON.stringify(look)), { color, sound: false })
      const read = async (only = layer(page)) => {
        await still(page)
        expect(await weakText(page, only)).toEqual([])
      }
      await openDay(page, { at: '08:00', morning: true })
      await expect(page.locator('html')).toHaveAttribute('data-color', color)
      await expect(layer(page)).toBeVisible()
      for (let left = await steps(page); left > 0; left--) {
        // With one answer, so both looks of it are there.
        const answer = step(page).locator('[role="radio"], .leftovers .pill, .ideas .pill').nth(1)
        if (await answer.isVisible()) await answer.click()
        await read()
        await main(page).click()
      }
      await page.clock.setFixedTime(new Date('2027-09-10T21:30:00Z'))
      await page.reload()
      const card = page.getByRole('region', { name: 'Evening check-in' })
      await expect(card).toBeVisible()
      await read(card)
      await enter(page)
      await step(page).getByRole('checkbox').first().click()
      for (let left = await steps(page); left > 0; left--) {
        if (left === 1) await page.waitForTimeout(1500)
        await read()
        await main(page).click()
      }
    })
  }
})

test('on a phone it fills the screen, the buttons stay in their place, and nothing sticks out', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 700 })
  const isWhole = async () => {
    const box = (await layer(page).boundingBox())!
    expect([box.width, box.height].map(Math.round)).toEqual([390, 700])
    expect(await layer(page).evaluate((box) => [box, ...box.querySelectorAll('*')].filter((one) => one.scrollWidth > one.clientWidth + 1 && getComputedStyle(one).overflowX === 'auto').length)).toBe(0)
    return Math.round((await main(page).boundingBox())!.y)
  }
  await openDay(page, { at: '08:00', morning: true })
  await expect(layer(page)).toBeVisible()
  await still(page)
  const places = new Set<number>()
  for (let left = await steps(page); left > 0; left--) {
    places.add(await isWhole())
    await main(page).click()
  }
  await page.clock.setFixedTime(new Date('2027-09-10T21:30:00Z'))
  await page.reload()
  await enter(page)
  await still(page)
  for (let left = await steps(page); left > 0; left--) {
    places.add(await isWhole())
    await main(page).click()
  }
  expect(places.size).toBe(1)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
})

const SIZES = [[1920, 950], [1280, 720], [1024, 768], [390, 844]] as const

/** Where its words begin, not its box. */
const wordsOf = (one: Locator) =>
  one.evaluate((element) => {
    const range = document.createRange()
    range.selectNodeContents(element)
    return range.getBoundingClientRect().left
  })

test('in every window size all words begin on one line, and the ring around a field touches nothing', async ({ page }) => {
  await openDay(page, { at: '08:00', morning: true })
  await goTo(page, 'Your 3 big things today')
  await step(page).locator('.ideas .pill').first().click()
  await step(page).getByRole('textbox').focus()
  for (const [width, height] of SIZES) {
    await page.setViewportSize({ width, height })
    await still(page)
    const from = await wordsOf(step(page).locator('h3'))
    expect(Math.abs((await wordsOf(layer(page).locator('h2'))) - from)).toBeLessThan(2)
    expect(Math.abs((await wordsOf(layer(page).getByRole('button', { name: 'Back' }))) - from)).toBeLessThan(2)
    const free = await step(page).locator('.big-things li:has(input)').evaluate((field) => {
      const { outlineStyle, outlineWidth, outlineOffset } = getComputedStyle(field)
      const gap = field.getBoundingClientRect().top - field.previousElementSibling!.getBoundingClientRect().bottom
      return outlineStyle === 'solid' ? gap - parseFloat(outlineWidth) - parseFloat(outlineOffset) : 0
    })
    expect(free).toBeGreaterThan(4)
  }
})

test('in every window size, a name can be as long as it wants: it stays inside, and so do its buttons', async ({ page }) => {
  test.setTimeout(40_000)
  const isInside = async () => {
    for (const [width, height] of SIZES) {
      await page.setViewportSize({ width, height })
      await still(page)
      const outside = await step(page).evaluate((box) => {
        const { left, right } = box.getBoundingClientRect()
        const parts = [...box.querySelectorAll('*')].map((one) => ({ one, place: one.getBoundingClientRect() }))
        return parts.filter(({ place }) => place.left < left || place.right > right).map(({ one }) => one.outerHTML.slice(0, 80))
      })
      expect(outside).toEqual([])
      // What is too long ends with dots. In a flex box there would be none, and the last letter is cut through.
      const cut = await step(page).evaluate((box) =>
        [...box.querySelectorAll('button, span')]
          .filter((one) => one.scrollWidth > one.clientWidth + 1 && getComputedStyle(one).overflow === 'hidden')
          .filter((one) => getComputedStyle(one).textOverflow !== 'ellipsis' || getComputedStyle(one).display !== 'block')
          .map((one) => one.textContent),
      )
      expect(cut).toEqual([])
    }
  }
  await openDay(page, { at: '08:00', morning: true })
  await goTo(page, 'Your 3 big things today')
  const names = ['Write the long letter about the broken window in the kitchen and the door that never closes', `Read ${'averylongword'.repeat(7)}`]
  for (const name of names) {
    await step(page).getByRole('textbox').fill(name)
    await step(page).getByRole('textbox').press('Enter')
    await expect(step(page).getByRole('button', { name: `Take ${name} away` })).toBeVisible()
  }
  await isInside()
  await main(page).click()

  await page.clock.setFixedTime(new Date('2027-09-10T21:30:00Z'))
  await page.reload()
  await enter(page)
  for (const name of names) await expect(step(page).getByRole('checkbox', { name })).toBeVisible()
  await isInside()
  await goTo(page, 'What about the rest?')
  await isInside()
})

test('with less motion the steps only fade, and the score is there at once', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const onlyFades = async () => {
    for (let left = await steps(page); left > 1; left--) {
      await main(page).click()
      expect(await step(page).evaluate((one) => getComputedStyle(one).transform)).toBe('none')
    }
  }
  await openDay(page, { at: '08:00', morning: true })
  await expect(layer(page)).toBeVisible()
  await onlyFades()
  await main(page).click()
  await expect(layer(page)).toHaveCount(0)
  await page.clock.setFixedTime(new Date('2027-09-10T21:30:00Z'))
  await page.reload()
  await enter(page)
  await onlyFades()
  const [shown, said] = await layer(page).locator('.score-number > span').allTextContents()
  expect(said).toBe(`Day score ${shown} of 100`)
  await expect(page.locator('.effects > *')).toHaveCount(0)
})

test('the score counts up, and it ends at the score of the day', async ({ page }) => {
  await openDay(page, { at: '21:30' })
  await enter(page)
  await goTo(page, 'Your day')
  const [number, words] = [layer(page).locator('.score-number > span').first(), layer(page).locator('.score-number > span').last()]
  const seen = Number(await number.textContent())
  const score = Number(/\d+/.exec((await words.textContent())!)![0])
  expect(seen).toBeLessThan(score)
  await expect(number).toHaveText(String(score), { timeout: 1500 })
})
