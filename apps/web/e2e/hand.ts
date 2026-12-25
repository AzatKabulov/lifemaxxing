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
