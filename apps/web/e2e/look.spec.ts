import { COLORS } from '@lifemaxxing/core'
import { expect, type Locator, type Page } from '@playwright/test'
import { weakText } from './contrast.ts'
import { check, field, openDay, sheet, suggestion, words } from './day.ts'
import { still } from './still.ts'
import { test } from './test.ts'
import { forgetCopy, onTwin, plugIn, unplug } from './twin.ts'

// Contrast is measured behind every word, pixel by pixel. That takes a busy computer a while.
test.describe.configure({ timeout: 40_000 })

const openIn = async (page: Page, color: string, path: string) => {
  await page.addInitScript((look) => localStorage.setItem('look', JSON.stringify(look)), { color, sound: false })
  await page.goto(path)
  await expect(page.locator('html')).toHaveAttribute('data-color', color)
}

/** How far the biggest and the smallest are apart. */
const apart = (sizes: number[]) => Math.max(...sizes) - Math.min(...sizes)

for (const { key: color, name } of COLORS) {
  test(`all text can be read in ${name}`, async ({ page }) => {
    // High enough to have the whole page in one picture.
    await page.setViewportSize({ width: 1920, height: 1500 })
    await openIn(page, color, '/parts')
    await page.getByRole('button', { name: 'Done (1)' }).click()
    await still(page)
    expect(await weakText(page)).toEqual([])

    await page.getByRole('button', { name: 'Side sheet' }).click()
    await still(page)
    expect(await weakText(page, page.getByRole('dialog', { name: 'Gym' }))).toEqual([])
  })
}

test.describe('on the Today page', () => {
  test.use({ timezoneId: 'UTC' })

  for (const { key: color, name } of COLORS) {
    test(`all text can be read in ${name}`, async ({ page }) => {
      await page.setViewportSize({ width: 1920, height: 1080 })
      await page.addInitScript((look) => localStorage.setItem('look', JSON.stringify(look)), { color, sound: false })
      const read = async (only?: Locator) => {
        await still(page)
        expect(await weakText(page, only)).toEqual([])
      }
      await openDay(page)
      await page.getByRole('button', { name: 'Done (3)' }).click()
      await read()
      await field(page).fill('move swimming to 6pm')
      await page.keyboard.press('Enter')
      const quick = page.getByRole('region', { name: 'Quick tasks' })
      await quick.getByRole('button', { name: 'New quick task' }).click()
      await read()
      await field(page).fill('gym to 6pm')
      await read(page.getByRole('region', { name: 'Tell me your day' }))
      await field(page).fill('')

      await words(page, 'Gym').click()
      await read(sheet(page))
      await page.keyboard.press('Escape')
      await expect(sheet(page)).toHaveCount(0)

      await suggestion(page, 'Walk').click()
      for (const title of ['Walk', 'Gym', 'Call Mum', 'Evening close', 'Read 20 pages']) await check(page, title).click()
      await expect(page.getByRole('button', { name: 'Done (8)' })).toBeVisible()
      for (let i = 0; i < 3; i += 1) await quick.getByRole('button', { name: /^Done/ }).click()
      await expect(quick).toContainText('All clear')
      await read()
      await page.getByRole('radio', { name: /^Saturday, 11/ }).click()
      await expect(page.getByText('Nothing planned yet.')).toBeVisible()
      await read()
    })
  }

  // The background stands still while the cards move over it, so a word that is fine here can be too weak a bit further up.
  for (const color of ['phthalo', 'gold']) {
    test(`on a phone the example words of a field can be read wherever they are scrolled to: ${color}`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 })
      await page.addInitScript((look) => localStorage.setItem('look', JSON.stringify(look)), { color, sound: false })
      await openDay(page)
      await page.getByRole('region', { name: 'Quick tasks' }).getByRole('button', { name: 'New quick task' }).click()
      const empty = page.getByRole('region', { name: 'Quick tasks' }).getByRole('textbox')
      await expect(empty).toBeVisible()
      for (const top of [650, 500, 350, 200]) {
        await empty.evaluate((it, to) => {
          it.closest('.page')!.scrollBy({ top: it.getBoundingClientRect().top - to, behavior: 'instant' })
        }, top)
        await still(page)
        expect(await weakText(page), `field at ${top}`).toEqual([])
      }
    })
  }

  test('the heads of all cards are alike, and stay inside their cards', async ({ page }) => {
    await openDay(page)
    for (const width of [1920, 1280, 1100, 1024, 768, 390, 360]) {
      await page.setViewportSize({ width, height: 900 })
      await still(page)
      const heads = await page.locator('.card-place > .card:has(> .card-head)').evaluateAll((cards) =>
        cards.map((card) => {
          const { top, right } = card.getBoundingClientRect()
          const edge = right - Number.parseFloat(getComputedStyle(card).paddingRight)
          const title = card.querySelector('.card-head h2')!.getBoundingClientRect()
          const parts = [...card.querySelectorAll('.card-head :is(h2, .chip, button)')].map((part) => part.getBoundingClientRect())
          return {
            title: title.top + title.height / 2 - top,
            buttons: [...card.querySelectorAll('.card-head .button-round')].map((button) => button.getBoundingClientRect().height),
            over: Math.max(...parts.map((part) => part.right - edge)),
          }
        }),
      )
      expect(heads.length).toBeGreaterThan(5)
      expect(apart(heads.map(({ title }) => title)), `titles at ${width}`).toBeLessThan(1)
      expect(apart(heads.flatMap(({ buttons }) => buttons)), `buttons at ${width}`).toBeLessThan(1)
      expect(Math.max(...heads.map(({ over }) => over)), `out of the card at ${width}`).toBeLessThan(1)
    }
  })

  test('the contrast check leaves out words that are scrolled out of sight', async ({ page }) => {
    await openDay(page)
    await words(page, 'Gym').click()
    // At 1040 the word "Note" is right behind the button "Remove".
    for (const height of [1060, 1050, 1040, 1030]) {
      await page.setViewportSize({ width: 1920, height })
      await still(page)
      expect(await weakText(page, sheet(page)), `${height} high`).toEqual([])
    }
  })

  test('it also leaves out drawn words that are scrolled out of sight', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await openDay(page)
    const word = page.getByRole('slider', { name: 'Sleep' }).getByText('Poor', { exact: true })
    // Right behind the white shape of the menu on top.
    await word.evaluate((it) => it.closest('.page')!.scrollBy({ top: it.getBoundingClientRect().top - 30, behavior: 'instant' }))
    await still(page)
    const [behind, menu] = [(await word.boundingBox())!, (await page.getByRole('link', { name: 'Today', exact: true }).boundingBox())!]
    expect(behind.y + behind.height).toBeLessThan(menu.y + menu.height)
    expect(await weakText(page)).toEqual([])
  })
})

for (const { key: color, name } of COLORS) {
  test(`all text on Edit and Me can be read in ${name}, on a laptop and on a phone`, async ({ page }) => {
    // High enough to have the whole page in one picture.
    const read = async () => {
      for (const [width, height] of [
        [1920, 1500],
        [390, 2400],
      ] as const) {
        await page.setViewportSize({ width, height })
        await still(page)
        expect(await page.getByRole('main').evaluate((main) => main.scrollHeight - main.clientHeight), `at ${width}`).toBe(0)
        expect(await weakText(page), `at ${width}`).toEqual([])
      }
    }
    await openIn(page, color, '/edit')
    const cards = page.getByRole('list', { name: 'Cards of Today' }).getByRole('listitem')
    await cards.nth(0).getByRole('switch').click()
    await cards.last().getByRole('switch').click()
    await read()

    await page.goto('/me')
    await page.getByRole('textbox', { name: 'A new day starts at' }).fill('13:00')
    await page.getByRole('textbox', { name: 'Name' }).focus()
    await expect(page.getByText('A day starts between midnight and noon')).toBeVisible()
    await read()

    // With every card hidden, Today has one line of its own.
    await page.goto('/edit')
    await cards.last().waitFor()
    for (const toggle of await cards.getByRole('switch').all()) if (await toggle.isChecked()) await toggle.click()
    await page.getByRole('link', { name: 'Today', exact: true }).click()
    const line = page.getByText('Your other cards are hidden')
    await expect(line).toBeVisible()
    await still(page)
    expect(await weakText(page, line)).toEqual([])
  })
}

test('the contrast check finds text that is too weak', async ({ page }) => {
  await openIn(page, 'gold', '/parts')
  await page.addStyleTag({ content: '.card h2 { color: rgb(255 255 255 / 0.3) }' })
  await still(page)
  expect((await weakText(page)).map(({ text }) => text)).toContain('Buttons')
})

test('the picked pill is round from the first paint', async ({ page }) => {
  await openIn(page, 'phthalo', '/parts')
  await still(page)
  const box = (await page.getByRole('radio', { name: 'Classic 25/5' }).boundingBox())!
  const corner = await page.screenshot({ clip: { x: box.x, y: box.y, width: 3, height: 3 } })
  const middle = await page.screenshot({ clip: { x: box.x + 30, y: box.y + 3, width: 3, height: 3 } })
  const brightness = (picture: Buffer) =>
    page.evaluate(async (data) => {
      const image = new Image()
      image.src = `data:image/png;base64,${data}`
      await image.decode()
      const pen = new OffscreenCanvas(3, 3).getContext('2d')!
      pen.drawImage(image, 0, 0)
      return pen.getImageData(0, 0, 3, 3).data[0]!
    }, picture.toString('base64'))
  expect(await brightness(middle)).toBeGreaterThan(240)
  expect(await brightness(corner)).toBeLessThan(140)
})

test('the white shape lies on what is picked, also when the window changed before the first picture', async ({ page }) => {
  // A tab that nobody has looked at yet is built but not drawn, and the browser only tells sizes when it draws.
  await page.addInitScript(() => {
    window.ResizeObserver = class extends ResizeObserver {
      override observe(...what: Parameters<ResizeObserver['observe']>) {
        window.addEventListener('first-picture', () => super.observe(...what), { once: true })
      }
    }
  })
  await page.setViewportSize({ width: 1280, height: 850 })
  await openIn(page, 'phthalo', '/')
  const shapes = page.locator('.picked')
  // The menu and the week have one each, and cards bring their own.
  await expect(shapes.nth(1)).toBeAttached()
  await page.setViewportSize({ width: 1920, height: 950 })
  await page.evaluate(() => window.dispatchEvent(new Event('first-picture')))

  const offBy = () =>
    shapes.evaluateAll((copies) => {
      const distances = copies.flatMap((copy) => {
        const box = copy.getBoundingClientRect()
        const picked = copy.parentElement!.querySelector(':scope > :is([aria-current="page"], [aria-checked="true"])')!
        const below = picked.getBoundingClientRect()
        const cut = /^inset\(([^)]*?) round/.exec(getComputedStyle(copy).clipPath)![1]!
        const [top = 0, right = top, bottom = top, left = right] = cut.split(' ').map(Number.parseFloat)
        return [box.top + top - below.top, box.right - right - below.right, box.bottom - bottom - below.bottom, box.left + left - below.left]
      })
      return Math.max(...distances.map(Math.abs))
    })
  await expect.poll(offBy).toBeLessThan(2)
})

test('the white shape slides all the way, also when the browser tells the size in between', async ({ page }) => {
  await openIn(page, 'phthalo', '/parts')
  // When the font comes in the middle of it, the pills get other widths, and then the shape is right to start again.
  await still(page)
  const slide = await page.getByRole('radio', { name: 'Deep 50/10' }).evaluate(async (pill: HTMLElement) => {
    pill.click()
    await Promise.resolve()
    const [move] = pill.parentElement!.querySelector(':scope > .picked')!.getAnimations()
    move!.pause()
    // Sizes are told right before a picture is drawn. A slide that was cut off is idle then.
    for (let picture = 0; picture < 3; picture += 1) await new Promise(requestAnimationFrame)
    return move!.playState
  })
  expect(slide).toBe('paused')
})

test('"less motion" fades instead of moving, by the switch or by the laptop', async ({ page }) => {
  const travels = () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--travel').trim())
  await page.goto('/me')
  expect(await travels()).toBe('1')
  await page.getByRole('switch', { name: 'Less motion' }).click()
  expect(await travels()).toBe('0')
  await page.reload()
  expect(await travels()).toBe('0')
  await page.getByRole('switch', { name: 'Less motion' }).click()
  await expect.poll(travels).toBe('1')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect.poll(travels).toBe('0')
})

test('what is picked before the planner is there is saved, also when the page is reloaded in between', async ({ page }) => {
  const less = page.getByRole('switch', { name: 'Less motion' })
  // This one comes with the planner.
  const clock = page.getByRole('switch', { name: '24-hour clock' })
  await page.goto('/me')
  await expect(clock).toBeVisible()
  await expect(less).not.toBeChecked()
  await unplug(page)
  await forgetCopy(page)
  await page.reload()
  await less.click()
  await page.reload()
  await expect(less).toBeChecked()
  await expect(clock).toHaveCount(0)
  await plugIn(page)
  await expect(clock).toBeVisible()
  await expect(less).toBeChecked()
  await expect.poll(() => onTwin(page, 'profiles')).toMatchObject([{ less_motion: true }])
})

for (const path of ['/parts', '/', '/edit', '/me']) {
  test(`nothing is cut off between 1280 and 1920, and on a phone: ${path}`, async ({ page }) => {
    await openIn(page, 'phthalo', path)
    for (const width of [1920, 1536, 1280, 1024, 390]) {
      await page.setViewportSize({ width, height: 850 })
      await page.waitForTimeout(150)
      const wide = await page.getByRole('main').evaluate((main) => main.scrollWidth - main.clientWidth)
      expect(wide, `at ${width}`).toBe(0)
    }
  })
}

test('in a low window the end of the page and the whole menu can still be reached', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 500 })
  await page.goto('/')
  await still(page)
  const main = page.getByRole('main')
  expect((await main.boundingBox())!.height).toBe(500)
  const last = page.getByRole('link', { name: 'Me', exact: true })
  await last.hover()
  await page.mouse.wheel(0, 600)
  await expect(last).toBeInViewport({ ratio: 1 })
  await last.click()
  await expect(page).toHaveURL('/me')
})

test('a card has the same icon on Today and on Edit', async ({ page }) => {
  /** The drawing of each icon, by the key of its card. */
  const icons = (cards: string, icon: string) =>
    page.locator(cards).evaluateAll(
      (all, inside) =>
        Object.fromEntries(
          all.flatMap((one) => {
            const drawing = one.querySelector(inside)
            return drawing ? [[one.getAttribute('data-card') ?? one.getAttribute('data-line'), drawing.innerHTML]] : []
          }),
        ),
      icon,
    )
  await openDay(page)
  // The drop and the moon are filled on Today, and the card for quitting has the name of the habit and no icon.
  const { food: _food, sleep: _sleep, quit: _quit, ...today } = await icons('[data-card]', '.card-head svg')
  expect(Object.keys(today)).toHaveLength(10)
  await page.goto('/edit')
  await page.getByRole('list', { name: 'Cards of Today' }).waitFor()
  expect(await icons('[data-line]', '.edit-icon')).toMatchObject(today)
})
