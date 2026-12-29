import { addDays, finishTask, itemOf, planTask, reopenItem, todayOf, type Day, type Item, type World } from '@lifemaxxxing/core'
import type { Step } from '@lifemaxxxing/data'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useLineActs } from '../day/useLineActs.ts'
import { TICK_WAIT } from '../look/timing.ts'
import { hush } from '../parts/messages.ts'
import { useAct } from '../planner/useAct.ts'
import { usePlanner } from '../planner/usePlanner.ts'

/**
 * What can be done with a task on this page. A ticked one stays in its place for a moment: its light can run, and a
 * second click takes it back. `shown` is the planner with those tasks still the way they were.
 */
export function useTaskActs(world: World) {
  const { rows } = world
  const planner = usePlanner()
  const { tell } = useAct()
  const lines = useLineActs()

  const [kept, setKept] = useState<ReadonlyMap<string, Item>>(new Map())
  useEffect(() => {
    if (kept.size === 0) return
    const timer = setTimeout(() => setKept(new Map()), TICK_WAIT)
    return () => clearTimeout(timer)
  }, [kept])
  const shown = useMemo(
    () => (kept.size === 0 ? world : { ...world, rows: { ...rows, items: new Map([...rows.items, ...kept]) } }),
    [world, rows, kept],
  )

  /** What was ticked here. Taking it back brings its old day back too. */
  const ticked = useRef(new Map<string, Step>())
  const tick = ({ id, title }: Item, done: boolean): boolean => {
    const before = ticked.current.get(id)
    ticked.current.delete(id)
    const stood = itemOf(shown.rows, id)!
    let isMade: boolean
    if (done) {
      const step = tell(`${title} done`, (now) => finishTask(now, { id }))
      if (step) ticked.current.set(id, step)
      isMade = step !== null
    } else if (before && planner.undo(before) !== null) {
      hush()
      isMade = true
    } else {
      isMade = tell(`${title} not done`, (now) => reopenItem(now, { id })) !== null
    }
    if (isMade) setKept(new Map(kept).set(id, stood))
    return isMade
  }

  const plan = (item: Item, day: Day) => lines.change(item, (now) => planTask(now, { id: item.id, day }))
  /** A day earlier or later. What has no day, or an old one, begins with today. */
  const shift = (item: Item, by: 1 | -1) => {
    const today = todayOf(world)
    const isAhead = item.day !== null && item.day >= today
    if (isAhead || by === 1) plan(item, isAhead ? addDays(item.day!, by) : today)
  }
  return { shown, tick, plan, shift, remove: lines.remove }
}

export type TaskActs = ReturnType<typeof useTaskActs>
