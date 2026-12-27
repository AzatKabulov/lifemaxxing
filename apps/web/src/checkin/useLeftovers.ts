import {
  addDays,
  leftoversOf,
  placeLeftovers,
  type CheckIn,
  type Day,
  type Item,
  type LeftoverPlace,
  type World,
} from '@lifemaxxing/core'
import { useState } from 'react'
import { useAct } from '../planner/useAct.ts'

/** Where a line can go. `day` is today in the morning and tomorrow in the evening. */
export type Answer = 'day' | 'later' | 'drop'

export interface Leftover {
  item: Item
  /** The day it is left over from. */
  from: Day
  answer: Answer | null
}

export interface Leftovers {
  lines: readonly Leftover[]
  /** Null takes the answer back. */
  place: (lines: readonly Leftover[], answer: Answer | null) => void
}

/** One line got its answer, or all of them had one before a reload. */
export const isPlaced = ({ lines }: Leftovers): boolean => lines.length === 0 || lines.some(({ answer }) => answer !== null)

/** What is still open. A line that got its answer here stays in its place, so nothing jumps and it can be changed. */
export function useLeftovers(world: World, { which, day }: { which: CheckIn; day: Day }): Leftovers {
  const { act } = useAct()
  const next = which === 'morning' ? day : addDays(day, 1)
  /** Every line that was left over since this is open, in the order in which it came, and its old day. */
  const [seen, setSeen] = useState<ReadonlyMap<string, Day>>(new Map())

  const open = new Map(leftoversOf(world, { which, day }).map(({ id, day: from }) => [id, from!]))
  const news = [...open].filter(([id, from]) => seen.get(id) !== from)
  const all = news.length > 0 ? new Map([...seen, ...news]) : seen
  if (all !== seen) setSeen(all)

  /** Read from the line itself, so it is right after Undo and after what another step did with it. */
  const answerOf = ({ id, status, day: there }: Item): Answer | null => {
    if (open.has(id)) return null
    if (status === 'dropped') return 'drop'
    if (there === null) return 'later'
    return there === next ? 'day' : null
  }
  const lines = [...all].flatMap(([id, from]): Leftover[] => {
    const item = world.rows.items.get(id)
    if (!item || item.deleted_at || item.status === 'done') return []
    const answer = answerOf(item)
    return answer || open.has(id) ? [{ item, from, answer }] : []
  })

  const place = (some: readonly Leftover[], answer: Answer | null) => {
    const to = (from: Day): LeftoverPlace => (answer === null ? { day: from } : answer === 'day' ? { day: next } : answer)
    const words = some.length === 1 ? `${some[0]!.item.title} placed` : `${some.length} lines placed`
    act(words, (now) => placeLeftovers(now, some.map(({ item, from }) => ({ id: item.id, day: from, to: to(from) }))))
  }
  return { lines, place }
}
