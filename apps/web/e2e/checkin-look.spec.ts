import { COLORS } from '@lifemaxxing/core'
import { expect } from '@playwright/test'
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

test('with less motion the steps only fade, and the score is there at once', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await openDay(page, { at: '21:30' })
  await enter(page)
  for (let left = await steps(page); left > 1; left--) {
    await main(page).click()
    expect(await step(page).evaluate((one) => getComputedStyle(one).transform)).toBe('none')
  }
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
