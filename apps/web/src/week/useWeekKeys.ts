import { freePlace, itemOf, stepLonger, stepPlace, type Day, type Item, type WeekPlace, type WeekStep, type World } from '@lifemaxxxing/core'
import { useLayoutEffect, useRef, useState, type FocusEvent, type KeyboardEvent, type RefObject } from 'react'
import { hasLostFocus } from '../day/useWalk.ts'
import { isCovered } from '../parts/Layer.tsx'
import { blockKey, boxOf, dayOfKey, idOfKey, TRAY, type DayView } from './views.ts'

/** With Ctrl a key moves the block. */
const STEPS: Record<string, WeekStep> = {
  ArrowUp: 'earlier',
  ArrowDown: 'later',
  ArrowLeft: 'day before',
  ArrowRight: 'day after',
  Home: 'anytime',
}

/** When this one of the day begins. What has no time stands above everything else. */
const startOf = ({ anytime, blocks }: DayView, at: number) => blocks[at - anytime.length]?.from ?? -Infinity

interface WeekActs {
  place: (item: Item, to: WeekPlace) => void
  stretch: (item: Item, length_min: number) => void
  remove: (item: Item) => void
  /** Opens the week with this day. */
  goTo: (day: Day) => void
}

interface WeekLists {
  week: readonly DayView[]
  /** What has no day, from top to bottom. */
  tray: readonly Item[]
  today: Day
}

/**
 * The whole week is one stop for the Tab key, and the tray is another one. The arrow keys go from block to block, with
 * Ctrl they move it, and with Shift they pull at its lower edge. The focus stays on what was moved, also in another week.
 */
export function useWeekKeys(world: World, board: RefObject<HTMLElement | null>, { week, tray, today }: WeekLists, acts: WeekActs) {
  const { rows } = world
  /** For each day what it has, from top to bottom. */
  const days = week.map(({ day, anytime, blocks }) => [...anytime, ...blocks.map(({ line }) => line)].map(({ id }) => blockKey(day, id)))
  const loose = tray.map(({ id }) => blockKey(TRAY, id))
  const names = [...days, loose]
  const all = names.flat()
  const here = useRef<{ key: string; at: number } | null>(null)
  /** What was moved gets the focus as soon as it stands in its new place. */
  const wanted = useRef<string | null>(null)
  const [last, setLast] = useState<string | null>(null)

  const boxOfKey = (key: string) => board.current?.querySelector<HTMLElement>(`button[data-block="${CSS.escape(key)}"]`) ?? null
  const placeOf = (key: string) => {
    const x = names.findIndex((keys) => keys.includes(key))
    return { x, y: names[x]?.indexOf(key) ?? -1 }
  }

  useLayoutEffect(() => {
    if (wanted.current) {
      const box = boxOfKey(wanted.current)
      if (!box) return
      wanted.current = null
      box.focus({ preventScroll: true })
      box.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      return
    }
    if (!here.current || !hasLostFocus()) return
    // It is gone, or it stands on another day now. Else the one that takes its place gets the keys.
    const { key, at } = here.current
    const day = names[dayOfKey(key) === TRAY ? days.length : week.findIndex((one) => one.day === dayOfKey(key))] ?? []
    const next = all.find((one) => idOfKey(one) === idOfKey(key)) ?? day[Math.min(at, day.length - 1)] ?? all[0]
    here.current = null
    if (next) boxOfKey(next)?.focus({ preventScroll: true })
  })

  /** The block of a neighbour that begins at about the same time. */
  const beside = (key: string, by: 1 | -1): string | undefined => {
    const { x, y } = placeOf(key)
    if (!week[x]) return undefined
    const from = startOf(week[x], y)
    for (let to = x + by; days[to]; to += by) {
      const away = days[to]!.map((one, row) => ({ one, far: startOf(week[to]!, row) === from ? 0 : Math.abs(startOf(week[to]!, row) - from) }))
      const [nearest] = away.toSorted((a, b) => a.far - b.far)
      if (nearest) return nearest.one
    }
    return undefined
  }

  const walk = (key: string, name: string): string | undefined | null => {
    const { x, y } = placeOf(key)
    const day = names[x] ?? []
    if (name === 'ArrowUp') return day[y - 1]
    if (name === 'ArrowDown') return day[y + 1]
    if (name === 'ArrowLeft') return beside(key, -1)
    if (name === 'ArrowRight') return beside(key, 1)
    if (name === 'Home') return day[0]
    if (name === 'End') return day.at(-1)
    return null
  }

  const place = (item: Item, to: WeekPlace) => {
    wanted.current = blockKey(to?.day ?? TRAY, item.id)
    acts.place(item, to)
    if (to && week.every(({ day }) => day !== to.day)) acts.goTo(to.day)
  }
  const move = (item: Item, key: string) => {
    // Out of the tray it goes to today, or to the first day of another week, where there is still room.
    if (item.day === null) return place(item, freePlace(world, item, week.some(({ day }) => day === today) ? today : week[0]!.day))
    if (key === 'End') return place(item, null)
    const to = stepPlace(world, item.id, STEPS[key]!)
    if (to) place(item, to)
  }

  const onKeyDown = (event: KeyboardEvent) => {
    const key = boxOf(event.target)?.dataset.block
    if (!key || event.altKey) return
    const item = itemOf(rows, idOfKey(key))
    const isOpen = item?.status === 'open'
    if (event.ctrlKey || event.metaKey) {
      if (!(event.key in STEPS || event.key === 'End') || event.shiftKey) return
      if (isOpen && (item.day !== null || event.key === 'ArrowLeft')) move(item, event.key)
    } else if (event.shiftKey) {
      if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
      const length = isOpen && item.start_min !== null ? stepLonger(rows, item, event.key === 'ArrowDown' ? 1 : -1) : null
      if (length !== null) acts.stretch(item!, length)
    } else if (event.key === 'Delete') {
      // Holding the key would go on with the next block.
      if (item && !event.repeat) acts.remove(item)
    } else {
      const next = walk(key, event.key)
      if (next === null) return
      if (next) boxOfKey(next)?.focus()
    }
    event.preventDefault()
  }

  const first = week.flatMap(({ day, blocks }) => blocks.map(({ line }) => ({ key: blockKey(day, line.id), line }))).find(({ line }) => line.status === 'open')
  return {
    /** The one that can be reached with Tab. */
    stop: last !== null && days.flat().includes(last) ? last : (first?.key ?? days.flat()[0]),
    trayStop: last !== null && loose.includes(last) ? last : loose[0],
    onKeyDown,
    onFocus: ({ target }: FocusEvent) => {
      const key = boxOf(target)?.dataset.block
      if (!key) return
      wanted.current = null
      here.current = { key, at: placeOf(key).y }
      setLast(key)
    },
    onBlur: () => {
      // An open sheet gives the focus back when it closes.
      if (!isCovered()) here.current = null
    },
  }
}
