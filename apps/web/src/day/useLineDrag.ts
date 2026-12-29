import { apply, itemOf, linesOf, moveItem, same, type Day, type Group, type Item, type Place, type World } from '@lifemaxxxing/core'
import { useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { restOf, useDrag, type Spot } from '../parts/useDrag.ts'
import { lineOf } from './useWalk.ts'

/** This far around the list a line can still be let go. Further away it goes back to its place. (px) */
const AROUND = 40
/** The place it has now keeps it a little, so the lines don't jump when a hand trembles. (px) */
const KEEPS = 6

const outside = (at: number, from: number, to: number) => Math.max(from - at, at - to, 0)

/** A place for the line, seen from the upper left corner of the list. */
interface Slot {
  to: { group: Group; before: string | null }
  left: number
  right: number
  middle: number
}

/** All places it can go to, as if it was not in the list any more. So they stay the same while the others make room. */
function slotsFor(lists: HTMLElement, id: string, isOpen: (id: string) => boolean): Slot[] {
  const from = restOf(lists)
  const slots: Slot[] = []
  const own = lists.querySelector<HTMLElement>(`[data-line="${CSS.escape(id)}"]`)?.offsetHeight ?? 0
  for (const column of lists.querySelectorAll('.day-list > *')) {
    /** So much higher is everything in this column that stands below it. */
    let gone = 0
    for (const part of column.querySelectorAll<HTMLElement>('[data-group]')) {
      const list = part.querySelector('ul')!
      const place = restOf(list)
      const [left, top] = [place.left - from.left, place.top - from.top - gone]
      let height = 0
      const add = (before: string | null) =>
        slots.push({ to: { group: part.dataset.group as Group, before }, left, right: left + list.offsetWidth, middle: top + height + own / 2 })
      for (const line of list.querySelectorAll<HTMLElement>('[data-line]:not([inert])')) {
        if (line.dataset.line === id || !isOpen(line.dataset.line!)) continue
        add(line.dataset.line!)
        height += line.offsetHeight
      }
      add(null)
      gone += list.offsetHeight - Math.max(height, Number.parseFloat(getComputedStyle(list).minHeight))
    }
  }
  return slots
}

const cardOf = (lists: HTMLElement | null) => lists?.closest('.card') ?? null
const buttonOf = (lists: HTMLElement | null, day: Day) => cardOf(lists)?.querySelector(`.day[data-key="${day}"]`) ?? null

/** The day of the week strip at this place. The days share the whole strip, so there are no holes between them. */
function dayAt(strip: Element, { x, y }: Spot): Day | null {
  const { left, right, top, bottom, width } = strip.getBoundingClientRect()
  const days = strip.querySelectorAll<HTMLElement>('.day[data-key]')
  return x < left || x >= right || y < top || y > bottom ? null : days[Math.floor(((x - left) / width) * days.length)]!.dataset.key!
}

/**
 * Lines can be dragged to another place of their day, or onto another day of the week strip.
 * Habits stay where they are, because their time counts for every day.
 * `seen` is the day as it will be when the line is let go: the others make room, and it already has its new time.
 */
export function useLineDrag(world: World, day: Day, onDrop: (item: Item, to: Place) => void) {
  const { rows } = world
  /** The box around all lines of the day. */
  const lists = useRef<HTMLDivElement>(null)
  const slots = useRef<{ all: Slot[]; now: Slot | null } | null>(null)
  const [to, setTo] = useState<Place | null>(null)
  const shown = useRef<Place | null>(null)
  const show = (place: Place | null) => {
    if (same(place, shown.current)) return
    shown.current = place
    setTo(place)
  }

  const placeAt = (id: string, spot: Spot): Place | null => {
    const other = dayAt(cardOf(lists.current)!.querySelector('.days')!, spot)
    if (other) return { day: other }
    const box = lists.current!.getBoundingClientRect()
    const card = cardOf(lists.current)!.getBoundingClientRect()
    if (outside(spot.x, card.left, card.right) > AROUND || outside(spot.y, box.top, card.bottom) > AROUND) return null

    if (!slots.current) {
      const open = new Set(linesOf(rows, day).flatMap((line) => (line.status === 'open' ? line.id : [])))
      slots.current = { all: slotsFor(lists.current!, id, (other) => open.has(other)), now: null }
    }
    const { all, now } = slots.current
    const across = ({ left, right }: Slot) => outside(spot.x - box.left, left, right)
    const away = (slot: Slot) => Math.abs(slot.middle + box.top - spot.middle) - (slot === now ? KEEPS : 0)
    const nearest = all.toSorted((a, b) => across(a) - across(b) || away(a) - away(b))[0]
    slots.current.now = nearest ?? null
    return nearest?.to ?? null
  }
  /** Where it goes from here, or null when it stays as it is. */
  const goalAt = (id: string, spot: Spot) => {
    const place = placeAt(id, spot)
    return place && moveItem(world, { id, to: place }).length > 0 ? place : null
  }

  const { held, start, ...drag } = useDrag(lists, {
    over: (id, spot) => show(goalAt(id, spot)),
    drop: (id, spot) => {
      const goal = spot && goalAt(id, spot)
      slots.current = null
      show(null)
      if (goal) onDrop(itemOf(rows, id)!, goal)
      return goal && 'day' in goal ? buttonOf(lists.current, goal.day) : null
    },
    find: (id) => lists.current?.querySelector(`[data-line="${CSS.escape(id)}"]:not([inert])`) ?? null,
  })

  const isDay = to !== null && 'day' in to
  // The day below the pointer lights up.
  useLayoutEffect(() => {
    const day = to && 'day' in to ? buttonOf(lists.current, to.day) : null
    day?.setAttribute('data-drop', '')
    return () => day?.removeAttribute('data-drop')
  }, [to])

  const id = held?.id
  const moved = useMemo(() => (id && to ? apply(rows, moveItem(world, { id, to })) : rows), [id, to, rows, world])
  return {
    ...drag,
    held,
    lists,
    isDay,
    seen: isDay ? rows : moved,
    inHand: id === undefined ? undefined : itemOf(moved, id),
    onPointerDown: ({ nativeEvent: press }: PointerEvent<HTMLElement>) => {
      const line = lineOf(press.target!)
      const thing = (press.target as Element).closest<HTMLElement>('[data-line]')
      if (line && thing && itemOf(rows, line)?.status === 'open') start(press, line, thing)
    },
  }
}
