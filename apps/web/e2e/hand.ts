import type { Locator, Page } from '@playwright/test'

/** The middle of something, or a place inside it. Playwright's own clicks would wait until nothing moves. */
export async function spot(target: Locator, across = 0.5, down = 0.5) {
  const box = await target.boundingBox()
  if (!box) throw new Error('Not on the page')
  return [box.x + box.width * across, box.y + box.height * down] as const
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

/** Takes something with the mouse and carries it somewhere, on the way in steps like a hand. It is still held there. */
export async function carry(page: Page, from: Place, to: Place) {
  await page.mouse.move(...from)
  await page.mouse.down()
  await page.mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, { steps: 6 })
  await page.mouse.move(...to, { steps: 6 })
}

/** A finger. The browser itself hears it, so the page scrolls below it like on a real phone. */
export async function finger(page: Page) {
  const hand = await page.context().newCDPSession(page)
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', touchPoints: { x: number; y: number }[]) =>
    hand.send('Input.dispatchTouchEvent', { type, touchPoints })
  let at: Place = [0, 0]
  return {
    down: async (place: Place) => {
      at = place
      await send('touchStart', [{ x: at[0], y: at[1] }])
    },
    move: async (place: Place) => {
      const from = at
      for (let step = 1; step <= 10; step += 1) {
        at = [from[0] + ((place[0] - from[0]) * step) / 10, from[1] + ((place[1] - from[1]) * step) / 10]
        await send('touchMove', [{ x: at[0], y: at[1] }])
        await page.waitForTimeout(16)
      }
    },
    up: () => send('touchEnd', []),
  }
}
