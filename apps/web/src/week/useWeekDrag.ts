import {
  apply,
  dayStartOf,
  itemOf,
  MINUTES_PER_DAY,
  placeItem,
  same,
  startFrom,
  type Day,
  type Item,
  type WeekPlace,
  type World,
} from '@lifemaxxxing/core'
import { useMemo, useRef, useState, type RefObject } from 'react'
import { FASTEST, near, useDrag, type Spot } from '../parts/useDrag.ts'
import { blockKey, idOfKey, TRAY } from './views.ts'

/** This far around the week a block can still be let go. Further away it goes back to its place. (px) */
const AROUND = 40
/** The hours are low, so they scroll slower than a whole page. */
const SLOWER = 0.45

const outside = (at: number, from: number, to: number) => Math.max(from - at, at - to, 0)

/** So far the hand has to go towards an edge before the hours scroll. (px) */
const TOWARDS = 12

/**
 * The hours scroll along when the hand is near their upper or lower edge, the closer the faster. But only when it went
 * there: what comes from above the hours passes their upper edge, and what is picked up near an edge can go to the side.
 */
export function hoursScroll() {
  let last = performance.now()
  let [highest, lowest] = [Infinity, -Infinity]
  return (hours: Element, y: number) => {
    const now = performance.now()
    const way = Math.min(50, now - last) * FASTEST * SLOWER
    last = now
    highest = Math.min(highest, y)
    lowest = Math.max(lowest, y)
    const { top, bottom } = hours.getBoundingClientRect()
    // Above the hours is a place of its own, so there they stay.
    const up = y < top || lowest - y < TOWARDS ? 0 : near(y - top)
    const down = y - highest < TOWARDS ? 0 : near(bottom - y)
    if (up !== down) hours.scrollTop += (down - up) * way
  }
}

/** Which minute of a day is at this height of the window. */
export function minuteAt(board: Element, start: number, y: number): number {
  const { top, height } = board.querySelector('.week-grid')!.getBoundingClientRect()
  return start + ((y - top) / height) * MINUTES_PER_DAY
}

export interface Goal {
  to: WeekPlace
  /** How wide the column is there. (px) */
  wide: number
}

/**
 * Blocks can be dragged to another day and time, above the hours, where they have no time, and into the tray, where they
 * have no day. What stands there gets one.
 * `goal` is where it would land. Habits stay where they are, because their time counts for every day.
 */
export function useWeekDrag(world: World, days: readonly Day[], board: RefObject<HTMLElement | null>, onDrop: (item: Item, to: WeekPlace) => void) {
  const { rows } = world
  const [goal, setGoal] = useState<Goal | null>(null)
  const shown = useRef<Goal | null>(null)
  const show = (next: Goal | null) => {
    if (same(next, shown.current)) return
    shown.current = next
    setGoal(next)
  }
  /** On another day it has another name. */
  const [landed, setLanded] = useState<string | null>(null)
  /** How big it is in its new place, so the copy gets there with the right size. */
  const [size, setSize] = useState<{ width: number; height: number } | null>(null)
  const home = useRef(0)
  const scroll = useRef<ReturnType<typeof hoursScroll>>(() => {})

  /** Where it goes from here, or null when it stays as it is. */
  const goalAt = (id: string, { x, y, middle }: Spot): Goal | null => {
    const item = itemOf(rows, id)
    if (!item) return null
    const goTo = (to: WeekPlace, wide: number) => (placeItem(world, { id, to }).length > 0 ? { to, wide } : null)
    const tray = board.current!.querySelector('.week-tray')!.getBoundingClientRect()
    if (outside(x, tray.left, tray.right) === 0 && outside(y, tray.top, tray.bottom) === 0) return goTo(null, tray.width)

    const columns = board.current!.querySelectorAll('.week-column')
    const [first, end] = [columns[0]!.getBoundingClientRect(), columns[columns.length - 1]!.getBoundingClientRect()]
    const { top } = board.current!.querySelector('.week-hours')!.getBoundingClientRect()
    const card = board.current!.querySelector('.week-card')!.getBoundingClientRect()
    if (outside(x, first.left, end.right) > AROUND || outside(y, card.top, card.bottom) > AROUND) return null

    const at = Math.floor(((x - first.left) / (end.right - first.left)) * days.length)
    const day = days[Math.max(0, Math.min(days.length - 1, at))]!
    const start = minuteAt(board.current!, dayStartOf(rows), middle - home.current / 2)
    return goTo({ day, start_min: y < top ? null : startFrom(rows, item, start) }, first.width)
  }

  const boxOfKey = (key: string) => board.current?.querySelector<HTMLElement>(`[data-block="${CSS.escape(key)}"]`) ?? null

  const { held, start, ...drag } = useDrag(board, {
    over: (key, spot) => {
      scroll.current(board.current!.querySelector('.week-hours')!, spot.y)
      show(goalAt(idOfKey(key), spot))
    },
    drop: (key, spot) => {
      const id = idOfKey(key)
      const goal = spot && goalAt(id, spot)
      show(null)
      setLanded(goal ? blockKey(goal.to?.day ?? TRAY, id) : key)
      if (goal) onDrop(itemOf(rows, id)!, goal.to)
      return null
    },
    find: (key) => {
      const box = boxOfKey(landed ?? key)
      if (box) setSize({ width: box.offsetWidth, height: box.offsetHeight })
      return box
    },
  })

  const key = held && (held.leaves === 'no' ? held.id : (landed ?? held.id))
  const id = held && idOfKey(held.id)
  const moved = useMemo(() => (id && goal ? apply(rows, placeItem(world, { id, to: goal.to })) : rows), [id, goal, rows, world])

  return {
    ...drag,
    held,
    /** The original, as long as it is only a ghost. */
    key,
    goal,
    moved,
    size: held?.leaves === 'no' ? null : size,
    start: (press: PointerEvent, box: HTMLElement) => {
      const key = box.dataset.block!
      if (itemOf(rows, idOfKey(key))?.status !== 'open') return
      home.current = box.offsetHeight
      scroll.current = hoursScroll()
      start(press, key, box)
    },
  }
}
