import { itemOf, type Item, type TaskGroup, type World } from '@lifemaxxxing/core'
import { motion } from 'motion/react'
import { useLayoutEffect, useMemo, useRef, type KeyboardEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { lineOf } from '../day/useWalk.ts'
import { CheckLine } from '../parts/CheckLine.tsx'
import { groupName, taskNote } from './taskWords.tsx'
import { useSight } from './useSight.ts'
import type { TaskActs } from './useTaskActs.ts'
import type { TaskDrag } from './useTaskDrag.ts'
import { useTaskWalk } from './useTaskWalk.ts'

/** All rows of a kind are equally high, so the place of each one is known without drawing it. (rem) */
const TASK = 3.75
const HEAD = 2.75

interface Row {
  key: string
  height: number
  /** The part of the list it stands in. */
  group: string
  /** Null for the title of a part. */
  item: Item | null
}

const rowsOf = (groups: readonly TaskGroup[]): Row[] =>
  groups.flatMap(({ key, items }) => [
    ...(key === 'all' ? [] : [{ key: `head ${key}`, height: HEAD, group: key, item: null }]),
    ...items.map((item): Row => ({ key: item.id, height: TASK, group: key, item })),
  ])

/** Over the days a whole row would hide too many of them. So its copy gets short there, with the hand in its middle. */
const smallAt = (grip: string) => ({ width: '18rem', marginLeft: `calc(${Number.parseFloat(grip)}px - 9rem)`, transformOrigin: '9rem 50%' })

interface TaskRowsProps {
  world: World
  /** What is open: a list, or the id of a project. */
  list: string
  label: string
  groups: readonly TaskGroup[]
  inProject: boolean
  acts: TaskActs
  drag: TaskDrag
  onOpen: (id: string) => void
  /** What was just added. The list scrolls there. */
  added: string | null
  /** Stands there when the list is empty. */
  empty: ReactNode
}

/**
 * A list of tasks, also a very long one. Keys: up and down go from task to task, Space ticks, Enter opens, Delete
 * removes, and Ctrl with left or right moves it a day.
 */
export function TaskRows({ world, list, label, groups, inProject, acts, drag, onOpen, added, empty }: TaskRowsProps) {
  const rows = useMemo(() => rowsOf(groups), [groups])
  const ids = useMemo(() => rows.flatMap(({ item }) => item?.id ?? []), [rows])
  const { held, x, y, over, holder, onPointerDown } = drag
  const walk = useTaskWalk(holder, ids)
  const { box, total, inSight, show } = useSight(list, rows, [walk.stop, held?.id])

  // Only when something was added, not when the list changes later.
  const shown = useRef(added)
  useLayoutEffect(() => {
    if (added && added !== shown.current) show(added)
    shown.current = added
  }, [added, show])

  const onKeyDown = (event: KeyboardEvent) => {
    const item = itemOf(world.rows, lineOf(event.target) ?? '')
    if (!item || event.altKey || event.shiftKey) return
    if (event.ctrlKey || event.metaKey) {
      const by = { ArrowLeft: -1, ArrowRight: 1 }[event.key] as 1 | -1 | undefined
      if (!by || item.status !== 'open') return
      acts.shift(item, by)
    } else if (event.key === 'Enter' || event.key === 'Delete') {
      // Holding the key would go on with the next one.
      if (event.repeat) return event.preventDefault()
      if (event.key === 'Enter') onOpen(item.id)
      else acts.remove(item)
    } else if (!walk.go(event.key, item.id)) return
    event.preventDefault()
  }

  /** `stood` is the task as this list knows it: one that was just ticked keeps its words. */
  const words = (stood: Item, group: string) => {
    const item = itemOf(world.rows, stood.id) ?? stood
    return (
      <CheckLine
        title={item.title}
        done={item.status === 'done'}
        note={taskNote(world, stood, { key: group, inProject })}
        tabIndex={item.id === walk.stop ? 0 : -1}
        onToggle={(next) => acts.tick(item, next)}
        onOpen={() => onOpen(item.id)}
      />
    )
  }

  const inHand = held && rows.find(({ key }) => key === held.id)
  const isSmall = over !== null || held?.leaves === 'into something'
  return (
    <div ref={box} className="task-scroll">
      {/* oxlint-disable-next-line jsx-a11y/no-static-element-interactions -- it only hears what the buttons inside it hear */}
      <div
        ref={holder}
        tabIndex={-1}
        className="outline-none"
        data-holding={held?.leaves === 'no' || undefined}
        onPointerDown={onPointerDown}
        onKeyDown={onKeyDown}
        onFocus={walk.onFocus}
        onBlur={walk.onBlur}
      >
        {rows.length === 0 ? (
          <div className="task-empty">{empty}</div>
        ) : (
          <ul aria-label={label} className="task-list" style={{ height: `${total}rem` }}>
            {inSight.map(({ row: { key, group, item, height }, top, place }) => (
              <li
                key={key}
                aria-setsize={rows.length}
                aria-posinset={place}
                data-line={item?.id}
                data-added={key === added ? '' : undefined}
                data-held={item && held?.id === key ? held.leaves : undefined}
                style={{ height: `${height}rem`, translate: `0 ${top}rem` }}
              >
                {item ? words(item, group) : <h3>{groupName(world, group)}</h3>}
              </li>
            ))}
          </ul>
        )}
      </div>
      {held &&
        inHand?.item &&
        createPortal(
          <motion.div
            className="in-hand task-in-hand"
            data-leaves={held.leaves}
            data-small={isSmall ? '' : undefined}
            style={{ x, y, left: held.left, top: held.top, width: held.width }}
            aria-hidden="true"
            inert
          >
            <div style={isSmall ? smallAt(held.grip) : { transformOrigin: held.grip }}>{words(inHand.item, inHand.group)}</div>
          </motion.div>,
          document.body,
        )}
    </div>
  )
}
