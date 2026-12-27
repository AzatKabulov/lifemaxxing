import type { Tables, World } from './changes.ts'
import { byPlace, byText, isThere, todayOf } from './day.ts'
import { isSeries } from './repeat.ts'
import type { Item } from './rows.ts'
import type { Day } from './time.ts'
import { dayWords } from './words.ts'

// What has to be finished by a certain day. That is not the day on which it is planned.

/** Everything open that is due up to that day, the oldest first. A rule is never due, only one of its days can be. */
export const dueTasksOf = (rows: Tables, day: Day): Item[] =>
  [...rows.items.values()]
    .filter((item) => item.due_day !== null && item.due_day <= day && item.status === 'open' && isThere(item) && !isSeries(item))
    .toSorted((a, b) => byText(a.due_day!, b.due_day!) || byPlace(a, b))

/** "due tomorrow", "was due Fri 12 Mar". It is late from the due day on, because then it needs to be done now. */
export function dueWords(world: World, { due_day }: Pick<Item, 'due_day'>): { words: string; isLate: boolean } | null {
  if (!due_day) return null
  const today = todayOf(world)
  return { words: `${due_day < today ? 'was due' : 'due'} ${dayWords(world, due_day)}`, isLate: due_day <= today }
}
