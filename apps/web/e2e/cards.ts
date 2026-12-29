import { CARDS, type CardRow, type Row } from '@lifemaxxxing/core'
import { dice } from '@lifemaxxxing/core/testing'
import type { Page } from '@playwright/test'
import { forgetCopy } from './twin.ts'

// The cards of Today in any order and size, for tests that look at Edit and Today side by side.

export type Arranged = Pick<CardRow, 'key' | 'size' | 'visible'>

/** Any order, any sizes, and about every fourth card hidden. The same start gives the same cards every time. */
export function byChance(start: number): Arranged[] {
  const roll = dice(start)
  const left = CARDS.map(({ key }) => key)
  return CARDS.map(() => ({
    key: left.splice(roll(left.length), 1)[0]!,
    size: roll(3) === 0 ? 'wide' : 'small',
    visible: roll(4) > 0,
  }))
}

/** The made-up server has the cards like this. The browser forgets its own copy, so the next page that opens shows them. */
export async function arrange(page: Page, cards: readonly Arranged[]) {
  await page.evaluate((all) => {
    const twin = JSON.parse(localStorage.getItem('twin')!) as { rows: { cards: (Row & CardRow)[] } }
    for (const row of twin.rows.cards) {
      const place = all.findIndex(({ key }) => key === row.key)
      if (place >= 0) Object.assign(row, all[place], { sort: (place + 1) * 10 })
    }
    localStorage.setItem('twin', JSON.stringify(twin))
  }, cards)
  await forgetCopy(page)
}

/** The rows of a grid as they are drawn: "food 2, sleep 2, quit 2". The number is how many of the 6 parts it takes. */
export const drawn = (page: Page): Promise<string[]> =>
  page.locator('.card-grid').evaluate((grid) => {
    const { width } = grid.getBoundingClientRect()
    const rows = new Map<number, string[]>()
    for (const card of grid.querySelectorAll<HTMLElement>(':scope > [data-card]')) {
      const line = rows.get(card.offsetTop) ?? []
      rows.set(card.offsetTop, line)
      line.push(`${card.dataset.card} ${Math.round((card.offsetWidth / width) * 6)}`)
    }
    return [...rows.values()].map((line) => line.join(', '))
  })

/** Words, buttons and fields that stick out of their card, and words that a box inside a card cuts off. */
export const cutOff = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const found = new Set<string>()
    for (const card of document.querySelectorAll('.card')) {
      const edge = card.getBoundingClientRect()
      const name = card.closest<HTMLElement>('[data-card]')?.dataset.card ?? card.getAttribute('aria-label')
      const isOut = (box: DOMRect) =>
        box.width > 0 && (box.left < edge.left - 1 || box.right > edge.right + 1 || box.top < edge.top - 1 || box.bottom > edge.bottom + 1)
      // The next quick tasks lie on a pile, and the white pill is a copy that only shows in part.
      const skipped = '.sr-only, [hidden], [inert], .picked, .quick-deck'
      const walker = document.createTreeWalker(card, NodeFilter.SHOW_TEXT)
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const words = node.textContent!.trim()
        const element = node.parentElement!
        if (!words || element.closest(skipped)) continue
        const range = document.createRange()
        range.selectNodeContents(node)
        if ([...range.getClientRects()].some(isOut)) found.add(`${name}: "${words}" sticks out`)
        for (let box: Element = element; box !== card; box = box.parentElement!) {
          if (getComputedStyle(box).overflowX !== 'visible' && box.scrollWidth > box.clientWidth + 1) found.add(`${name}: "${words}" is cut off`)
        }
      }
      for (const thing of card.querySelectorAll('button, input, textarea, [role="slider"]')) {
        if (!thing.closest(skipped) && isOut(thing.getBoundingClientRect())) {
          found.add(`${name}: "${thing.getAttribute('aria-label') ?? thing.textContent}" sticks out`)
        }
      }
    }
    return [...found]
  })
