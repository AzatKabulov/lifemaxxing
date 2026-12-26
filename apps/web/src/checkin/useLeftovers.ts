import { addDays, leftoversOf, placeLeftovers, type CheckIn, type Day, type Item, type LeftoverPlace, type World } from '@lifemaxxing/core'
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

/** What is still open. A line that got its answer here stays in its place, so nothing jumps and it can be changed. */
export function useLeftovers(world: World, { which, day }: { which: CheckIn; day: Day }): Leftovers {
  const { act } = useAct()
  const [answers, setAnswers] = useState<ReadonlyMap<string, { from: Day; answer: Answer | null }>>(new Map())
  const [order, setOrder] = useState<readonly string[]>([])

  const open = new Map(leftoversOf(world, { which, day }).map((item) => [item.id, item]))
  const news = [...open.keys()].filter((id) => !order.includes(id))
  if (news.length > 0) setOrder([...order, ...news])

  const lines = [...order, ...news].flatMap((id): Leftover[] => {
    const item = world.rows.items.get(id)
    const answered = answers.get(id)
    if (!item || item.deleted_at || item.status === 'done') return []
    // Also after Undo, which puts it back without a word.
    if (open.has(id)) return [{ item, from: item.day!, answer: null }]
    return answered?.answer ? [{ item, ...answered }] : []
  })

  const place = (some: readonly Leftover[], answer: Answer | null) => {
    const to = (from: Day): LeftoverPlace =>
      answer === null ? { day: from } : answer === 'day' ? { day: which === 'morning' ? day : addDays(day, 1) } : answer
    const words = some.length === 1 ? `${some[0]!.item.title} placed` : `${some.length} lines placed`
    act(words, (now) => placeLeftovers(now, some.map(({ item, from }) => ({ id: item.id, day: from, to: to(from) }))))
    setAnswers(new Map([...answers, ...some.map(({ item, from }) => [item.id, { from, answer }] as const)]))
  }
  return { lines, place }
}
