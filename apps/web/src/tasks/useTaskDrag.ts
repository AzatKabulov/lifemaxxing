import { itemOf, planTask, type Day, type Item, type World } from '@lifemaxxxing/core'
import { useRef, useState, type PointerEvent } from 'react'
import { lineOf } from '../day/useWalk.ts'
import { useDrag, type Spot } from '../parts/useDrag.ts'

const dayBox = (day: Day) => document.querySelector(`[data-plan-day="${day}"]`)
const dayAt = ({ x, y }: Spot): Day | null => document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-plan-day]')?.dataset.planDay ?? null

/** A task can be carried onto a day of the small calendar. Let go anywhere else, it goes back to its place. */
export function useTaskDrag(world: World, onDrop: (item: Item, day: Day) => void) {
  const holder = useRef<HTMLDivElement>(null)
  /** The day below the hand, if the task can go there. */
  const [over, setOver] = useState<Day | null>(null)

  const goalAt = (id: string, spot: Spot): Day | null => {
    const day = dayAt(spot)
    return day && planTask(world, { id, day }).length > 0 ? day : null
  }
  const { held, start, ...drag } = useDrag(holder, {
    over: (id, spot) => setOver(goalAt(id, spot)),
    drop: (id, spot) => {
      const day = spot && goalAt(id, spot)
      setOver(null)
      if (day) onDrop(itemOf(world.rows, id)!, day)
      return day ? dayBox(day) : null
    },
    find: (id) => holder.current?.querySelector(`[data-line="${CSS.escape(id)}"]`) ?? null,
  })

  return {
    ...drag,
    held,
    holder,
    over,
    onPointerDown: ({ nativeEvent: press }: PointerEvent<HTMLElement>) => {
      const id = lineOf(press.target!)
      const thing = (press.target as Element).closest<HTMLElement>('[data-line]')
      if (id && thing && itemOf(world.rows, id)?.status === 'open') start(press, id, thing)
    },
  }
}

export type TaskDrag = ReturnType<typeof useTaskDrag>
