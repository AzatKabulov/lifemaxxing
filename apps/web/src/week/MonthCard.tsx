import { addDays, areasIn, clockWords, formatDay, linesOf, monthBeside, shortList, weekdayName, weekdayOf, type Day, type Line, type World } from '@lifemaxxxing/core'
import { Link } from '@tanstack/react-router'
import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { lookOf, Mark } from './DayColumn.tsx'

/** So many things have room in a day. A month with six weeks has lower days. */
const mostOf = (weeks: number) => (weeks > 5 ? 3 : 4)
const STEPS: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }

interface MonthCardProps {
  world: World
  /** Only whole weeks. */
  weeks: readonly (readonly Day[])[]
  /** One of the month. */
  day: Day
  today: Day
  areas: readonly string[]
  /** Opens the month with this day. */
  onGoTo: (day: Day) => void
}

const focusDay = (grid: HTMLElement | null, day: Day) => grid?.querySelector<HTMLElement>(`[data-day="${day}"]`)?.focus()
const countWords = (count: number) => (count === 0 ? 'nothing planned' : `${count} ${count === 1 ? 'thing' : 'things'}`)

/**
 * A whole month. Each day shows what there is to do, without habits, because those are there every day. A click opens the
 * day. Keys: the arrows go from day to day, and page up and down to another month.
 */
export function MonthCard({ world, weeks, day, today, areas, onGoTo }: MonthCardProps) {
  const { rows } = world
  const grid = useRef<HTMLDivElement>(null)
  /** Gets the focus as soon as its month is there. */
  const wanted = useRef<Day | null>(null)
  const days = useMemo(() => weeks.flat(), [weeks])
  const lines = useMemo(() => {
    const isIn = areasIn(rows, areas)
    return new Map<Day, Line[]>(days.map((one) => [one, linesOf(rows, one).filter((line) => line.item && isIn(line))]))
  }, [rows, days, areas])
  const month = day.slice(0, 7)
  const [last, setLast] = useState<Day | null>(null)
  const stop = last?.startsWith(month) ? last : today.startsWith(month) ? today : `${month}-01`

  useLayoutEffect(() => {
    if (!wanted.current || !days.includes(wanted.current)) return
    focusDay(grid.current, wanted.current)
    wanted.current = null
  }, [days])

  const onKeyDown = (event: KeyboardEvent) => {
    const from = (event.target as Element).closest<HTMLElement>('[data-day]')?.dataset.day
    if (!from || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return
    if (event.key === 'PageUp' || event.key === 'PageDown') {
      wanted.current = monthBeside(day, event.key === 'PageDown' ? 1 : -1)
      onGoTo(wanted.current)
    } else if (STEPS[event.key]) focusDay(grid.current, addDays(from, STEPS[event.key]!))
    else return
    event.preventDefault()
  }

  return (
    <section className="card month-card" aria-label="Month">
      <div className="month-heads" aria-hidden="true">
        {weeks[0]!.map((one) => (
          <span key={one}>{weekdayName(weekdayOf(one)).slice(0, 3)}</span>
        ))}
      </div>
      {/* oxlint-disable-next-line jsx-a11y/no-static-element-interactions -- it only hears what the days inside it hear */}
      <div ref={grid} className="month-grid" onKeyDown={onKeyDown}>
        {days.map((one) => {
          const all = lines.get(one)!
          const { shown, more } = shortList(all, mostOf(weeks.length))
          return (
            <Link
              key={one}
              to="/"
              search={one === today ? {} : { day: one }}
              className="month-day"
              data-day={one}
              data-today={one === today ? '' : undefined}
              data-other={one.startsWith(month) ? undefined : ''}
              tabIndex={one === stop ? 0 : -1}
              aria-label={`Open ${formatDay(one)}${one === today ? ', today' : ''}, ${countWords(all.length)}`}
              onFocus={() => setLast(one)}
            >
              <b>{Number(one.slice(8))}</b>
              {shown.map((line) => (
                <span key={line.id} className="month-line" {...lookOf(line)}>
                  <Mark rows={rows} line={line} />
                  <span>{line.title}</span>
                  {line.start_min !== null && <time>{clockWords(rows, line.start_min)}</time>}
                </span>
              ))}
              {more > 0 && <small>{more} more</small>}
            </Link>
          )
        })}
      </div>
    </section>
  )
}
