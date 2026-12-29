import {
  apply,
  areasIn,
  clockTime,
  dayStartOf,
  itemLine,
  itemOf,
  placeItem,
  placeWords,
  stretchItem,
  trayOf,
  type Day,
  type Item,
  type World,
} from '@lifemaxxxing/core'
import { useMemo, useRef, type MouseEvent, type PointerEvent } from 'react'
import { useLineActs } from '../day/useLineActs.ts'
import { openFind } from '../find/Find.tsx'
import { useAct, type Make } from '../planner/useAct.ts'
import { InHand } from './InHand.tsx'
import { useLineSheets } from './useLineSheets.tsx'
import { useStretch } from './useStretch.ts'
import { minuteAt, useWeekDrag } from './useWeekDrag.ts'
import { useWeekKeys } from './useWeekKeys.ts'
import { boxOf, dayOfKey, idOfKey, viewOf, viewWith } from './views.ts'
import { WeekCard } from './WeekCard.tsx'
import { WeekTray } from './WeekTray.tsx'

/** Moves or stretches a block and says what came out of it. The mouse and the keys both end here. */
function useWeekActs() {
  const { tell } = useAct()
  return useMemo(() => {
    const change = ({ id }: Item, make: Make) =>
      tell((before, after) => {
        const [old, item] = [itemOf(before.rows, id), itemOf(after.rows, id)]
        return old && item ? placeWords(after, old, item) : ''
      }, make)
    return {
      place: (item: Item, to: Parameters<typeof placeItem>[1]['to']) => void change(item, (now) => placeItem(now, { id: item.id, to })),
      stretch: (item: Item, length_min: number) => void change(item, (now) => stretchItem(now, { id: item.id, length_min })),
    }
  }, [tell])
}

/** A click on an empty hour begins at the half hour above it. (min) */
const HALF = 30

interface WeekBoardProps {
  world: World
  /** All seven. */
  days: readonly Day[]
  today: Day
  /** The areas that are shown. None of them means all. */
  areas: readonly string[]
  /** Opens the week with this day. */
  onGoTo: (day: Day) => void
}

/**
 * The week and all that can be done with it. A click opens a block, and on an empty place it adds one. It can be dragged to another day and time, into the
 * tray and out of it, and its lower edge can be pulled.
 */
export function WeekBoard({ world, days, today, areas, onGoTo }: WeekBoardProps) {
  const { rows } = world
  const board = useRef<HTMLDivElement>(null)
  const { open, sheets } = useLineSheets(world, today)
  const { place, stretch } = useWeekActs()
  const { remove } = useLineActs()
  const drag = useWeekDrag(world, days, board, place)
  const { pulled, start: pull } = useStretch(world, board, stretch)

  const isIn = useMemo(() => areasIn(rows, areas), [rows, areas])
  const week = useMemo(() => days.map((day) => viewOf(rows, day, isIn)), [rows, days, isIn])
  const tray = useMemo(() => {
    const parts = trayOf(world).map(({ project, items }) => ({ project, items: items.filter((item) => isIn(itemLine(item))) }))
    return parts.filter(({ items }) => items.length > 0)
  }, [world, isIn])
  const keys = useWeekKeys(world, board, { week, tray: tray.flatMap(({ items }) => items), today }, { place, stretch, remove, goTo: onGoTo })

  const { held, goal, moved, key, size, x, y } = drag
  const id = held && idOfKey(held.id)
  /** The week as it will be when the hand lets go. Only the day below the hand is another one. */
  const seen = useMemo(() => {
    if (pulled) {
      const after = apply(rows, stretchItem(world, { id: idOfKey(pulled.key), length_min: pulled.length_min }))
      return week.map((view) => (view.day === dayOfKey(pulled.key) ? viewOf(after, view.day, isIn) : view))
    }
    if (!id || !goal) return week
    return week.map((view) => (view.day === goal.to?.day ? viewWith(view, viewOf(moved, view.day, isIn), id) : view))
  }, [week, pulled, id, goal, moved, rows, world, isIn])

  const pressed = useRef<EventTarget | null>(null)
  const onClick = ({ target, clientY }: MouseEvent) => {
    // After a drag there is a click too, on whatever lies around both places. The hand didn't mean that.
    if (target !== pressed.current) return
    const places = [...board.current!.querySelectorAll('.week-column, .week-anytime > div')]
    const place = places.indexOf(target as Element)
    if (place < 0) return
    const hasTime = (target as Element).matches('.week-column')
    const start = dayStartOf(rows)
    const at = Math.floor((minuteAt(board.current!, start, clientY) - start) / HALF) * HALF + start
    openFind({ day: days[place % days.length]!, start_min: hasTime ? clockTime(at) : null })
  }
  const onPointerDown = ({ nativeEvent: press }: PointerEvent) => {
    pressed.current = press.target
    const box = boxOf(press.target)
    if (!box) return
    if ((press.target as Element).closest('[data-edge]')) pull(press, box)
    else drag.start(press, box)
  }
  const leaves = held?.leaves
  const ghost = useMemo(() => (key && leaves ? { key, leaves } : undefined), [key, leaves])
  const inHand = id ? itemOf(moved, id) : undefined

  return (
    // oxlint-disable-next-line jsx-a11y/no-static-element-interactions -- it only hears what the buttons inside it hear
    <div
      ref={board}
      className="cards cards-week"
      data-hand={leaves === 'no' ? 'drags' : pulled ? 'pulls' : undefined}
      onPointerDown={onPointerDown}
      onClick={onClick}
      onKeyDown={keys.onKeyDown}
      onFocus={keys.onFocus}
      onBlur={keys.onBlur}
    >
      <WeekCard world={world} week={seen} today={today} ghost={ghost} pulled={pulled?.key} stop={keys.stop} onOpen={open} />
      <WeekTray
        rows={rows}
        parts={tray}
        ghost={ghost}
        stop={keys.trayStop}
        isPicked={areas.length > 0}
        isOver={goal !== null && goal.to === null}
        onOpen={open}
      />
      {sheets}
      {held && inHand && (
        <InHand
          rows={rows}
          held={held}
          x={x}
          y={y}
          line={itemLine(inHand)}
          wasLow={itemOf(rows, idOfKey(held.id))?.start_min === null}
          goal={goal}
          size={size}
        />
      )}
    </div>
  )
}
