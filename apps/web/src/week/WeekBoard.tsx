import { apply, itemLine, placeItem, placeWords, stretchItem, type Day, type Item, type World } from '@lifemaxxing/core'
import { useMemo, useRef, type PointerEvent } from 'react'
import { useLineActs } from '../day/useLineActs.ts'
import { useAct, type Make } from '../planner/useAct.ts'
import { InHand } from './InHand.tsx'
import { useLineSheets } from './useLineSheets.tsx'
import { useStretch } from './useStretch.ts'
import { useWeekDrag } from './useWeekDrag.ts'
import { useWeekKeys } from './useWeekKeys.ts'
import { boxOf, dayOfKey, idOfKey, viewOf, viewWith } from './views.ts'
import { WeekCard } from './WeekCard.tsx'

/** Moves or stretches a block and says what came out of it. The mouse and the keys both end here. */
function useWeekActs() {
  const { tell } = useAct()
  return useMemo(() => {
    const change = ({ id }: Item, make: Make) =>
      tell((before, after) => {
        const [old, item] = [before.rows.items.get(id), after.rows.items.get(id)]
        return old && item ? placeWords(after, old, item) : ''
      }, make)
    return {
      place: (item: Item, to: Parameters<typeof placeItem>[1]['to']) => void change(item, (now) => placeItem(now, { id: item.id, to })),
      stretch: (item: Item, length_min: number) => void change(item, (now) => stretchItem(now, { id: item.id, length_min })),
    }
  }, [tell])
}

interface WeekBoardProps {
  world: World
  /** All seven. */
  days: readonly Day[]
  today: Day
  /** Opens the week with this day. */
  onGoTo: (day: Day) => void
}

/**
 * The week and all that can be done with it. A click opens a block. It can be dragged to another day and time, and its
 * lower edge can be pulled.
 */
export function WeekBoard({ world, days, today, onGoTo }: WeekBoardProps) {
  const { rows } = world
  const board = useRef<HTMLDivElement>(null)
  const { open, sheets } = useLineSheets(world, today)
  const { place, stretch } = useWeekActs()
  const { remove } = useLineActs()
  const drag = useWeekDrag(world, days, board, place)
  const { pulled, start: pull } = useStretch(world, board, stretch)

  const week = useMemo(() => days.map((day) => viewOf(rows, day)), [rows, days])
  const keys = useWeekKeys(world, board, week, { place, stretch, remove, goTo: onGoTo })

  const { held, goal, moved, key, size, x, y } = drag
  const id = held && idOfKey(held.id)
  /** The week as it will be when the hand lets go. Only the day below the hand is another one. */
  const seen = useMemo(() => {
    if (pulled) {
      const after = apply(rows, stretchItem(world, { id: idOfKey(pulled.key), length_min: pulled.length_min }))
      return week.map((view) => (view.day === dayOfKey(pulled.key) ? viewOf(after, view.day) : view))
    }
    if (!id || !goal) return week
    return week.map((view) => (view.day === goal.to?.day ? viewWith(view, viewOf(moved, view.day), id) : view))
  }, [week, pulled, id, goal, moved, rows, world])

  const onPointerDown = ({ nativeEvent: press }: PointerEvent) => {
    const box = boxOf(press.target)
    if (!box) return
    if ((press.target as Element).closest('[data-edge]')) pull(press, box)
    else drag.start(press, box)
  }
  const leaves = held?.leaves
  const ghost = useMemo(() => (key && leaves ? { key, leaves } : undefined), [key, leaves])
  const inHand = id ? moved.items.get(id) : undefined

  return (
    // oxlint-disable-next-line jsx-a11y/no-static-element-interactions -- it only hears what the buttons inside it hear
    <div
      ref={board}
      className="cards cards-week"
      data-hand={leaves === 'no' ? 'drags' : pulled ? 'pulls' : undefined}
      onPointerDown={onPointerDown}
      onKeyDown={keys.onKeyDown}
      onFocus={keys.onFocus}
      onBlur={keys.onBlur}
    >
      <WeekCard world={world} week={seen} today={today} ghost={ghost} pulled={pulled?.key} stop={keys.stop} onOpen={open} />
      {sheets}
      {held && inHand && (
        <InHand
          rows={rows}
          held={held}
          x={x}
          y={y}
          line={itemLine(inHand)}
          wasLow={rows.items.get(idOfKey(held.id))?.start_min === null}
          goal={goal}
          size={size}
        />
      )}
    </div>
  )
}
