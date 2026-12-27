import type { Locator, Page } from '@playwright/test'

/**
 * The middle of something, or a place inside it. Playwright's own clicks would wait until nothing moves.
 * They also scroll the page: when a line still slides, each new try puts it at another edge of the window.
 * So after such a click things can be anywhere, and a hand can't reach what is outside the window.
 */
export async function spot(target: Locator, across = 0.5, down = 0.5) {
  const box = await target.boundingBox()
  if (!box) throw new Error('Not on the page')
  const [x, y] = [box.x + box.width * across, box.y + box.height * down]
  const { width, height } = target.page().viewportSize()!
  if (x < 0 || y < 0 || x > width || y > height) throw new Error(`Outside the window, at ${Math.round(x)}, ${Math.round(y)}. Scroll there first`)
  return [x, y] as const
}

type Place = readonly [number, number]

/** Clicks like a hand: at a steady pace, without waiting until the page has answered the click before. Or it drags. */
export async function clickFast(page: Page, spots: (Place | { from: Place; to: Place })[], pace: number) {
  const hand = await page.context().newCDPSession(page)
  const sent: Promise<unknown>[] = []
  const move = (type: 'mouseMoved' | 'mousePressed' | 'mouseReleased', x: number, y: number) =>
    sent.push(hand.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }))
  for (const spot of spots) {
    const { from, to } = 'from' in spot ? spot : { from: spot, to: spot }
    move('mouseMoved', ...from)
    move('mousePressed', ...from)
    await page.waitForTimeout(pace / 2)
    if (from !== to) {
      move('mouseMoved', (from[0] + to[0]) / 2, (from[1] + to[1]) / 2)
      await page.waitForTimeout(20)
      move('mouseMoved', ...to)
      await page.waitForTimeout(20)
    }
    move('mouseReleased', ...to)
    await page.waitForTimeout(pace / 2)
  }
  await Promise.all(sent)
}

/**
 * The clock of a page from `openDay` stands still, and with it all timers and whatever flies after a hand let go of it.
 * What the browser animates by itself goes on: fades, "+1" and everything in CSS.
 * `page.clock.runFor` goes to any moment after that, and `page.clock.resume` lets it run again.
 */
export const freeze = async (page: Page) => page.clock.pauseAt(await page.evaluate(() => Date.now()))

/**
 * A throw. It presses at the first place and lets go at the last one. (px, px, ms)
 * The clock of the page only goes on from place to place, so the hand has exactly this speed, however slow the computer is.
 * After it the clock stands still.
 */
export async function flick(page: Page, path: readonly (readonly [x: number, y: number, time: number])[]) {
  await freeze(page)
  let now = 0
  for (const [x, y, time] of path) {
    await page.clock.runFor(time - now)
    now = time
    await page.mouse.move(x, y)
    if (time === 0) await page.mouse.down()
  }
  await page.mouse.up()
}

/** Takes something with the mouse and carries it somewhere, on the way in steps like a hand. It is still held there. */
export async function carry(page: Page, from: Place, to: Place) {
  await page.mouse.move(...from)
  await page.mouse.down()
  await page.mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, { steps: 6 })
  await page.mouse.move(...to, { steps: 6 })
}

/**
 * Two habits of Safari. It never gives the keys to a button that is clicked, only to what lies around it, so a field that loses
 * them can't tell where they went. And after a click into marked text nothing is marked any more, unless `mouseup` was stopped.
 */
export const likeSafari = (page: Page) =>
  page.addInitScript(() => {
    window.addEventListener('mousedown', (event) => {
      const button = (event.target as Element).closest('button:not([tabindex])')
      if (!button || event.defaultPrevented) return
      event.preventDefault()
      const around = button.closest<HTMLElement>('[tabindex]')
      if (around) around.focus({ preventScroll: true })
      else (document.activeElement as HTMLElement | null)?.blur()
    })
    let isStopped = false
    window.addEventListener('mouseup', (event) => {
      isStopped = event.defaultPrevented
    })
    window.addEventListener('click', ({ target }) => {
      if (isStopped || !(target instanceof HTMLInputElement) || target.type !== 'text') return
      target.setSelectionRange(target.value.length, target.value.length)
    })
  })

/** A finger. The browser itself hears it, so the page scrolls below it like on a real phone. */
export async function finger(page: Page) {
  const hand = await page.context().newCDPSession(page)
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel', place?: Place, id = 0) =>
    hand.send('Input.dispatchTouchEvent', { type, touchPoints: place ? [{ x: place[0], y: place[1], id }] : [] })
  let at: Place = [0, 0]
  return {
    down: async (place: Place) => {
      at = place
      await send('touchStart', at)
    },
    move: async (place: Place) => {
      const from = at
      for (let step = 1; step <= 10; step += 1) {
        at = [from[0] + ((place[0] - from[0]) * step) / 10, from[1] + ((place[1] - from[1]) * step) / 10]
        await send('touchMove', at)
        await page.waitForTimeout(16)
      }
    },
    up: () => send('touchEnd'),
    /** Another finger touches something for a moment, while the first one stays. */
    second: async (place: Place) => {
      await send('touchStart', place, 1)
      await page.waitForTimeout(400)
      await send('touchEnd', place, 1)
    },
    /** The phone itself needs the finger, for example when a call comes in. */
    away: () => send('touchCancel'),
  }
}
