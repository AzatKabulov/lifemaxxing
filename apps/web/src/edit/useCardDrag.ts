import { apply, moveCard, same, type CardKey, type World } from '@lifemaxxxing/core'
import { useMemo, useRef, useState, type PointerEvent } from 'react'
import { lineOf } from '../day/useWalk.ts'
import { restOf, useDrag, type Spot } from '../parts/useDrag.ts'

/** This far around the card a row can still be let go. Further away it goes back to its place. (px) */
const AROUND = 40
/** The place it has now keeps it a little, so the rows don't jump when a hand trembles. (px) */
const KEEPS = 6

/** A place in the list: before this card, or at the end. */
interface Goal {
  before: CardKey | null
}
interface Slot extends Goal {
  /** Seen from the top of the list. */
  middle: number
}

/** All places it can go to, as if it was not in the list any more. So they stay the same while the others make room. */
function slotsFor(list: HTMLElement, key: string): Slot[] {
  const rows = [...list.querySelectorAll<HTMLElement>('[data-line]')]
  const own = rows.find((row) => row.dataset.line === key)?.offsetHeight ?? 0
  let height = 0
  const slots: Slot[] = []
  for (const row of rows) {
    if (row.dataset.line === key) continue
    slots.push({ before: row.dataset.line as CardKey, middle: height + own / 2 })
    height += row.offsetHeight
  }
  return [...slots, { before: null, middle: height + own / 2 }]
}

/**
 * Cards can be dragged to another place in the list on Edit.
 * `seen` has the cards as they will be when the row is let go, so the list and the small Today already show it.
 */
export function useCardDrag(world: World, onDrop: (key: CardKey, before: CardKey | null) => void) {
  const { rows } = world
  /** The box around all rows. */
  const box = useRef<HTMLDivElement>(null)
  /** Measured for these cards. Another tab can change their order while one is held. */
  const slots = useRef<{ cards: World['rows']['cards']; all: Slot[]; now: Slot | null } | null>(null)
  const [to, setTo] = useState<Goal | null>(null)
  const shown = useRef<Goal | null>(null)
  const show = (goal: Goal | null) => {
    if (same(goal, shown.current)) return
    shown.current = goal
    setTo(goal)
  }

  /** Where it goes from here, or null when it stays as it is. */
  const goalAt = (id: string, { x, y, middle }: Spot): Goal | null => {
    const card = box.current!.closest('.card')!.getBoundingClientRect()
    if (x < card.left - AROUND || x > card.right + AROUND || y < card.top - AROUND || y > card.bottom + AROUND) return null

    if (slots.current?.cards !== rows.cards) slots.current = { cards: rows.cards, all: slotsFor(box.current!, id), now: null }
    const { all, now } = slots.current
    const top = restOf(box.current!).top
    const away = (slot: Slot) => Math.abs(slot.middle + top - middle) - (slot === now ? KEEPS : 0)
    const nearest = all.toSorted((a, b) => away(a) - away(b))[0]!
    slots.current.now = nearest
    const { before } = nearest
    return moveCard(world, { key: id as CardKey, before }).length > 0 ? { before } : null
  }

  const { held, start, ...drag } = useDrag(box, {
    over: (id, spot) => show(goalAt(id, spot)),
    drop: (id, spot) => {
      const goal = spot && goalAt(id, spot)
      slots.current = null
      show(null)
      if (goal) onDrop(id as CardKey, goal.before)
      return null
    },
    find: (id) => box.current?.querySelector(`[data-line="${CSS.escape(id)}"]`) ?? null,
  })

  const key = held?.id as CardKey | undefined
  const seen = useMemo(() => (key && to ? apply(rows, moveCard(world, { key, before: to.before })) : rows), [key, to, rows, world])
  return {
    ...drag,
    held,
    box,
    seen,
    onPointerDown: ({ nativeEvent: press }: PointerEvent<HTMLElement>) => {
      const line = lineOf(press.target!)
      const thing = (press.target as Element).closest<HTMLElement>('[data-line]')
      if (line && thing) start(press, line, thing)
    },
  }
}
