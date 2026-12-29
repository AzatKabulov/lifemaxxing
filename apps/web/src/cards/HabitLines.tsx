import { habitOn, habitsOf, type HabitDay } from '@lifemaxxxing/core'
import { ChevronRight } from 'lucide-react'
import { useEffect, useId, useMemo, useState, type FocusEvent } from 'react'
import { TICK_WAIT } from '../look/timing.ts'
import { CheckLine, type CheckLineProps } from '../parts/CheckLine.tsx'
import type { CardProps } from './card.ts'
import { placeOf, type HabitPlace } from './habitIdeas.ts'
import { habitWords } from './habitWords.ts'
import { useHabitActs } from './useHabitActs.ts'

/** Is the mouse or are the keys in a box? */
function useVisit() {
  const [isInside, setInside] = useState(false)
  return {
    isInside,
    box: {
      onPointerEnter: () => setInside(true),
      onPointerLeave: () => setInside(false),
      onFocus: () => setInside(true),
      onBlur: (event: FocusEvent) => setInside(event.currentTarget.contains(event.relatedTarget)),
    },
  }
}

/**
 * The same things in the order they had when the mouse or the keys came to them. What is new comes last, so the next
 * click never hits another line.
 */
function useKeptOrder(all: readonly HabitDay[], isInside: boolean): readonly HabitDay[] {
  const [kept, setKept] = useState<readonly string[] | null>(null)
  if (isInside && !kept) setKept(all.map(({ habit }) => habit.id))
  if (!isInside && kept) setKept(null)
  return useMemo(() => {
    if (!kept) return all
    const place = ({ habit }: HabitDay) => (kept.includes(habit.id) ? kept.indexOf(habit.id) : kept.length)
    return all.toSorted((a, b) => place(a) - place(b))
  }, [all, kept])
}

/**
 * What an empty card shows stays until the mouse and the keys have left it: the words and the suggestions together. So the
 * suggestions never move under a quick hand, and a second click can take the first one back.
 */
export function useWelcome(isEmpty: boolean) {
  const { isInside, box } = useVisit()
  const [shows, setShows] = useState(isEmpty)
  if (isEmpty && !shows) setShows(true)
  const isOver = shows && !isEmpty && !isInside
  useEffect(() => {
    if (!isOver) return
    const timer = setTimeout(() => setShows(false), TICK_WAIT)
    return () => clearTimeout(timer)
  }, [isOver])
  return { shows, box }
}

type LineLook = Pick<CheckLineProps, 'icon' | 'aside' | 'cheer' | 'note'>

interface HabitLinesProps extends CardProps {
  /** What they are, for screen readers. */
  label: string
  habits: readonly HabitDay[]
  onOpen: (id: string) => void
  /** How a line of this card looks. Without it, only name and small words. */
  look?: (one: HabitDay) => LineLook
}

/**
 * Habits as lines: the circle ticks, the words open the sheet. A ticked one stays in its place. The ones that are not
 * due on this day are folded away.
 */
export function HabitLines({ world, day, today, label, habits, onOpen, look }: HabitLinesProps) {
  const { tick } = useHabitActs(day, today)
  const { isInside, box } = useVisit()
  const [showsRest, setShowsRest] = useState(false)
  const rest = useId()
  const lines = useKeptOrder(habits, isInside)
  const due = lines.filter((one) => one.due)
  const others = lines.filter((one) => !one.due)

  const line = (one: HabitDay) => (
    <li key={one.habit.id}>
      <CheckLine
        title={one.habit.name}
        done={one.done}
        note={habitWords(world.rows, one, day)}
        onToggle={(done) => tick(one, done)}
        onOpen={() => onOpen(one.habit.id)}
        {...look?.(one)}
      />
    </li>
  )
  if (lines.length === 0) return null
  return (
    <div className="habit-lines" data-ahead={day > today ? '' : undefined} {...box}>
      {due.length > 0 && <ul aria-label={label}>{due.map(line)}</ul>}
      {others.length > 0 && (
        <>
          <button type="button" className="fold" aria-expanded={showsRest} aria-controls={rest} onClick={() => setShowsRest(!showsRest)}>
            <ChevronRight className="size-5" />
            {day === today ? 'Not today' : 'Not on this day'} ({others.length})
          </button>
          <ul id={rest} hidden={!showsRest} aria-label="Not today">
            {others.map(line)}
          </ul>
        </>
      )}
    </div>
  )
}

/** The habits of a card on a day, in the order of the owner. */
export function useHabitsOn({ world: { rows }, day, today }: CardProps, place: HabitPlace): HabitDay[] {
  return useMemo(
    () => habitsOf(rows, day).filter((habit) => placeOf(habit) === place).map((habit) => habitOn(rows, habit, day, today)),
    [rows, day, today, place],
  )
}
