import { addDays, formatDay, isThere, profileOf, todayOf, weekdayName, weekdayOf, weekOf, type Day, type World } from '@lifemaxxing/core'
import { CalendarDays } from 'lucide-react'
import { useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { flushSync } from 'react-dom'
import { Card } from '../parts/Card.tsx'

const WEEKS = 4
const MOST_DOTS = 4
const STEP: Record<string, number | undefined> = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 7, ArrowUp: -7 }

/** What is still to do on each day, and what is due there. */
function loadOf({ rows }: World) {
  const load = new Map<Day, { open: number; due: number }>()
  const count = (day: Day | null, what: 'open' | 'due') => {
    if (day === null) return
    const now = load.get(day) ?? { open: 0, due: 0 }
    load.set(day, { ...now, [what]: now[what] + 1 })
  }
  for (const item of rows.items.values()) {
    if (item.status !== 'open' || !isThere(item)) continue
    count(item.day, 'open')
    count(item.due_day, 'due')
  }
  return load
}

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`

interface DayBoardProps {
  world: World
  /** The day that a task is held over. */
  over: Day | null
  isHolding: boolean
  onOpen: (day: Day) => void
}

/** The next four weeks. A task is dropped onto a day here, and a click opens that day on Today. */
export function DayBoard({ world, over, isHolding, onOpen }: DayBoardProps) {
  const today = todayOf(world)
  const weekStart = profileOf(world.rows)?.week_start
  const load = useMemo(() => loadOf(world), [world])
  const days = useMemo(() => {
    const [first] = weekOf(today, weekStart)
    return Array.from({ length: WEEKS * 7 }, (_, i) => addDays(first!, i))
  }, [today, weekStart])

  const box = useRef<HTMLDivElement>(null)
  const [last, setLast] = useState(today)
  const stop = last >= today && days.includes(last) ? last : today
  const onKeyDown = (event: KeyboardEvent) => {
    const by = STEP[event.key]
    if (!by || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return
    event.preventDefault()
    const next = addDays(stop, by)
    if (next < today || !days.includes(next)) return
    flushSync(() => setLast(next))
    box.current?.querySelector<HTMLElement>(`[data-plan-day="${next}"]`)?.focus()
  }

  return (
    <Card title="Drag onto a day" icon={<CalendarDays className="size-6" />} className="board-card">
      <div className="board" data-wanted={isHolding ? '' : undefined}>
        <div className="board-names" aria-hidden="true">
          {days.slice(0, 7).map((day) => (
            <span key={day}>{weekdayName(weekdayOf(day)).slice(0, 1)}</span>
          ))}
        </div>
        {/* oxlint-disable-next-line jsx-a11y/no-static-element-interactions -- it only hears what the buttons inside it hear */}
        <div ref={box} className="board-days" onKeyDown={onKeyDown}>
          {days.map((day) => {
            const { open, due } = load.get(day) ?? { open: 0, due: 0 }
            const date = Number(day.slice(8))
            if (day < today) {
              return (
                <span key={day} className="board-day" aria-hidden="true">
                  {date}
                </span>
              )
            }
            const says = [formatDay(day), day === today && 'today', open > 0 && `${open} to do`, due > 0 && `${plural(due, 'thing')} due`]
            return (
              <button
                key={day}
                type="button"
                className="board-day"
                data-plan-day={day}
                data-today={day === today ? '' : undefined}
                data-over={day === over ? '' : undefined}
                aria-label={says.filter(Boolean).join(', ')}
                tabIndex={day === stop ? 0 : -1}
                onFocus={() => setLast(day)}
                onClick={() => onOpen(day)}
              >
                {date === 1 ? <b>{formatDay(day, 'short').slice(-3)}</b> : date}
                <span className="board-dots">
                  {Array.from({ length: Math.min(MOST_DOTS, open + due) }, (_, i) => (
                    <i key={i} data-due={i < due ? '' : undefined} />
                  ))}
                </span>
              </button>
            )
          })}
        </div>
      </div>
    </Card>
  )
}
