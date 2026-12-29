import {
  addDays,
  bigThingsOf,
  clockWords,
  groupOf,
  itemLine,
  itemOf,
  lineWords,
  linesOf,
  moveItem,
  occurrenceOf,
  placeBeside,
  profileOf,
  type Day,
  type Group,
  type Item,
  type Line,
  type Place,
  type World,
} from '@lifemaxxxing/core'
import { ChevronRight, Repeat, Star } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useId, useMemo, type KeyboardEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useLessMotion } from '../look/look.ts'
import { SPRING } from '../look/timing.ts'
import { Button } from '../parts/Button.tsx'
import { CheckLine, useLinger } from '../parts/CheckLine.tsx'
import { SlidingLine } from '../parts/CheckList.tsx'
import { useLineActs } from './useLineActs.ts'
import { useLineTick } from './useLineTick.ts'
import { useLineDrag } from './useLineDrag.ts'
import { useSteady } from './useSteady.ts'
import { lineOf, useWalk } from './useWalk.ts'

const COLUMNS: readonly (readonly Group[])[] = [
  ['morning', 'anytime'],
  ['afternoon', 'evening'],
]
const NAMES: Record<Group, string> = { morning: 'Morning', anytime: 'Anytime', afternoon: 'Afternoon', evening: 'Evening' }

const onDay = (item: Item | undefined, by: 1 | -1): Place | null => (item?.day ? { day: addDays(item.day, by) } : null)
/** Where a line goes with Ctrl and an arrow key. */
const BESIDE: Record<string, (world: World, id: string) => Place | null> = {
  ArrowUp: (world, id) => placeBeside(world, id, -1),
  ArrowDown: (world, id) => placeBeside(world, id, 1),
  ArrowLeft: ({ rows }, id) => onDay(itemOf(rows, id), -1),
  ArrowRight: ({ rows }, id) => onDay(itemOf(rows, id), 1),
}

interface GroupPartProps {
  group: Group
  lines: readonly ReactNode[]
  /** Stands there when it has no lines. */
  free: string
}

function GroupPart({ group, lines, free }: GroupPartProps) {
  const less = useLessMotion()
  const title = useId()
  return (
    <motion.section
      layout={less ? false : 'position'}
      transition={{ layout: SPRING.snap }}
      className="group"
      data-group={group}
      aria-labelledby={title}
    >
      <h3 id={title}>{NAMES[group]}</h3>
      <ul className="relative">
        <AnimatePresence initial={false} mode="popLayout">
          {lines}
        </AnimatePresence>
      </ul>
      {lines.length === 0 && <p>{free}</p>}
    </motion.section>
  )
}

interface DayListProps {
  world: World
  day: Day
  today: Day
  showsDone: boolean
  onShowDone: (shows: boolean) => void
  onOpen: (line: Line) => void
  onPlan: () => void
}

/**
 * The lines of a day in four parts. A ticked line folds away into "Done", and the others slide up.
 * Lines can be dragged to another place or onto another day. Habits stay, because their time counts for every day.
 * Keys: up and down go from line to line, Space ticks, Enter opens, Delete removes, Ctrl with an arrow moves the line.
 */
export function DayList({ world, day, today, showsDone, onShowDone, onOpen, onPlan }: DayListProps) {
  const { rows } = world
  const { change, remove } = useLineActs()
  const tick = useLineTick(world, day, today)
  const less = useLessMotion()
  const doneList = useId()

  const move = (item: Item, find: (now: World) => Place | null) =>
    change(item, (now) => {
      const to = find(now)
      return to ? moveItem(now, { id: item.id, to }) : []
    })
  const { held, isDay, seen, inHand, x, y, lists, onPointerDown } = useLineDrag(world, day, (item, to) => move(item, () => to))

  const lines = useMemo(() => linesOf(seen, day), [seen, day])
  const big = useMemo(() => new Set(bigThingsOf(rows, day).map(({ id }) => id)), [rows, day])
  const waiting = useLinger(useMemo(() => lines.map(({ id, status }) => ({ id, done: status === 'done' })), [lines]))
  const isFolded = ({ id, status }: Line) => status === 'done' && !waiting.has(id)
  const open = lines.filter((line) => !isFolded(line))
  const done = lines.filter(isFolded)

  const box = useSteady<HTMLDivElement>(lines.length, held?.leaves === 'no')
  const walk = useWalk(box, open.map(({ id }) => id), showsDone ? done.map(({ id }) => id) : [])

  const onKeyDown = (event: KeyboardEvent) => {
    const id = lineOf(event.target)
    const line = lines.find((one) => one.id === id)
    if (!line || event.altKey || event.shiftKey) return
    const { item } = line
    if (event.ctrlKey || event.metaKey) {
      const beside = BESIDE[event.key]
      if (!beside || line.status !== 'open') return
      if (item) move(item, (now) => beside(now, item.id))
    } else if (event.key === 'Enter' || event.key === 'Delete') {
      // Holding the key would go on with the next line.
      if (event.repeat) return event.preventDefault()
      if (event.key === 'Enter') onOpen(line)
      else if (item) remove(item)
    } else if (!walk.go(event.key, line.id)) return
    event.preventDefault()
  }

  const words = (line: Line) => (
    <CheckLine
      title={line.title}
      done={line.status === 'done'}
      time={line.start_min === null ? 'any' : clockWords(rows, line.start_min)}
      mark={
        <>
          {big.has(line.id) && <Star className="big-star" aria-label="Big thing" />}
          {line.item && occurrenceOf(rows, line.id) && <Repeat className="repeats" aria-label="Repeats" />}
        </>
      }
      note={isFolded(line) ? undefined : lineWords(rows, line, day)}
      tabIndex={line.id === walk.stop ? 0 : -1}
      onToggle={(next) => tick(line, next)}
      onOpen={() => onOpen(line)}
    />
  )
  const row = (line: Line) => {
    const isHeld = held?.id === line.id
    return (
      <SlidingLine
        key={line.id}
        data-line={line.id}
        data-stays={line.item ? undefined : ''}
        data-ahead={!line.item && day > today ? '' : undefined}
        data-held={isHeld ? held.leaves : undefined}
        transition={{ layout: isHeld ? { duration: 0 } : SPRING.snap }}
      >
        {words(line)}
      </SlidingLine>
    )
  }
  /** What stands there every day by itself is no plan for this one. */
  const isFree = lines.length === 0 || (day >= today && lines.every(({ item }) => item === null))
  const clock = profileOf(rows)?.clock_24h === false ? '12' : undefined
  const isIn = (group: Group) => (line: Line) => groupOf(rows, line) === group

  return (
    // oxlint-disable-next-line jsx-a11y/no-static-element-interactions -- it only hears what the buttons inside it hear
    <div
      ref={box}
      className="day-box"
      data-clock={clock}
      onKeyDown={onKeyDown}
      onFocus={walk.onFocus}
      onBlur={walk.onBlur}
    >
      <div ref={lists} data-holding={held?.leaves === 'no' || undefined} onPointerDown={onPointerDown}>
        {isFree && (
          <div className="day-empty">
            <p>{day < today ? 'Nothing was planned.' : 'Nothing planned yet.'}</p>
            {day >= today && (
              <Button kind="strong" onClick={onPlan}>
                Plan my day
              </Button>
            )}
          </div>
        )}
        {lines.length > 0 && (
          <div className="day-list">
            {COLUMNS.map((groups) => (
              <div key={groups[0]}>
                {groups.map((group) => (
                  <GroupPart
                    key={group}
                    group={group}
                    lines={open.filter(isIn(group)).map(row)}
                    free={done.some(isIn(group)) ? 'All done' : 'Free'}
                  />
                ))}
              </div>
            ))}
          </div>
        )}
      </div>
      <motion.div layout={less ? false : 'position'} transition={{ layout: SPRING.snap }} className="day-foot">
        {done.length > 0 && (
          <>
            <button type="button" className="fold" aria-expanded={showsDone} aria-controls={doneList} onClick={() => onShowDone(!showsDone)}>
              <ChevronRight className="size-5" />
              Done ({done.length})
            </button>
            <ul id={doneList} hidden={!showsDone} className="day-done" style={{ '--rows': Math.ceil(done.length / 2) }}>
              <AnimatePresence initial={false}>{done.map(row)}</AnimatePresence>
            </ul>
          </>
        )}
      </motion.div>
      {held &&
        inHand &&
        createPortal(
          <motion.div
            className="in-hand"
            data-leaves={held.leaves}
            data-small={isDay || undefined}
            data-clock={clock}
            style={{ x, y, left: held.left, top: held.top, width: held.width }}
            aria-hidden="true"
            inert
          >
            <div style={{ transformOrigin: held.grip }}>{words(itemLine(inHand))}</div>
          </motion.div>,
          document.body,
        )}
    </div>
  )
}
