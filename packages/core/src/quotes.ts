import { oneLine } from './actions.ts'
import { same } from './changes.ts'
import { daysBetween, type Day } from './time.ts'

/** Written for this planner, so nobody else has a right on them. */
export const QUOTES: readonly string[] = [
  'Start with five minutes.',
  'One thing at a time is enough.',
  'Rest is part of the plan.',
  'Today only needs your next step.',
  'A slow day still counts.',
  'Make it easy to begin.',
  'You can start again at any hour.',
  'Do the next small thing.',
  'Leave tomorrow a little gift.',
  'Slow is still forward.',
]

const MOST = 500
const SOME_DAY: Day = '2000-01-01'

/**
 * One line for each day. `turn` counts how often the owner asked for another one: that goes backwards through the list,
 * so the line of tomorrow is still new tomorrow. Without a list, or with an empty one, it is one of our own.
 */
export function quoteOf(day: Day, list: readonly string[] | null, turn = 0): string {
  const quotes = list && list.length > 0 ? list : QUOTES
  const place = (daysBetween(SOME_DAY, day) - turn) % quotes.length
  return quotes.at(place)!
}

/** What the owner wrote, one quote in each line. Null when it is empty or the same as our own. */
export function quotesFrom(text: string): string[] | null {
  const lines = new Set(text.split('\n').map((line) => oneLine(line)))
  lines.delete('')
  const list = [...lines].slice(0, MOST)
  return list.length === 0 || same(list, QUOTES) ? null : list
}
