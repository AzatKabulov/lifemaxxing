import type { Locator, Page } from '@playwright/test'

/** The middle of something, or a place inside it. Playwright's own clicks would wait until nothing moves. */
export async function spot(target: Locator, across = 0.5, down = 0.5) {
  const box = await target.boundingBox()
  if (!box) throw new Error('Not on the page')
  return [box.x + box.width * across, box.y + box.height * down] as const
}

/** Clicks like a hand: at a steady pace, without waiting until the page has answered the click before. */
export async function clickFast(page: Page, spots: (readonly [number, number])[], pace: number) {
  const hand = await page.context().newCDPSession(page)
  const sent: Promise<unknown>[] = []
  const move = (type: 'mouseMoved' | 'mousePressed' | 'mouseReleased', x: number, y: number) =>
    sent.push(hand.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }))
  for (const [x, y] of spots) {
    move('mouseMoved', x, y)
    move('mousePressed', x, y)
    await page.waitForTimeout(pace / 2)
    move('mouseReleased', x, y)
    await page.waitForTimeout(pace / 2)
  }
  await Promise.all(sent)
}

/** Takes something with the mouse and carries it somewhere, on the way in steps like a hand. It is still held there. */
export async function carry(page: Page, from: readonly [number, number], to: readonly [number, number]) {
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
  let at = [0, 0] as readonly [number, number]
  return {
    down: async (place: readonly [number, number]) => {
      at = place
      await send('touchStart', [{ x: at[0], y: at[1] }])
    },
    move: async (place: readonly [number, number]) => {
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
