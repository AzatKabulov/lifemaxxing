import {
  clockTime,
  clockWords,
  dayStartOf,
  formatDay,
  MINUTES_PER_DAY,
  nowOf,
  weekdayName,
  weekdayOf,
  type Day,
  type Line,
  type World,
} from '@lifemaxxxing/core'
import { Link } from '@tanstack/react-router'
import { useEffectEvent, useLayoutEffect, useRef } from 'react'
import { AnytimeChip, DayColumn, type Ghost } from './DayColumn.tsx'
import { dayOfKey, type DayView } from './views.ts'

const HOUR = 60
/** The day is long, so the page opens here, with "07:00" as the first hour ... */
const OPENS_AT = 7 * HOUR - 15
/** ... or a bit further down, when the time it is now would be out of sight. So far down is it then. */
const NOW_AT = 0.7
/** Next to the time it is now there is no room for the one of an hour. (min) */
const TOO_NEAR = 18

interface WeekCardProps {
  world: World
  /** All seven. */
  week: readonly DayView[]
  today: Day
  ghost: Ghost | undefined
  pulled: string | undefined
  /** The one block that can be reached with Tab. */
  stop: string | undefined
  onOpen: (line: Line, day: Day) => void
}

/** The week as a calendar: a head for each day, what has no time, and below it the hours, which scroll by themselves. */
export function WeekCard({ world, week, today, ghost, pulled, stop, onOpen }: WeekCardProps) {
  const { rows } = world
  const start = dayStartOf(rows)
  const at = week.findIndex(({ day }) => day === today)
  const now = at < 0 ? null : nowOf(world)
  const hours = useRef<HTMLDivElement>(null)
  /** What only one day needs to know, so that the others are not drawn again. */
  const ofDay = (day: Day) => ({
    rows,
    ghost: ghost && dayOfKey(ghost.key) === day ? ghost : undefined,
    stop: stop && dayOfKey(stop) === day ? stop : undefined,
    onOpen,
  })

  const goToNow = useEffectEvent((box: HTMLElement) => {
    const topOf = (minutes: number) => ((minutes - start) / MINUTES_PER_DAY) * box.scrollHeight
    box.scrollTop = Math.max(topOf(OPENS_AT), now === null ? 0 : topOf(now) - box.clientHeight * NOW_AT)
  })
  useLayoutEffect(() => goToNow(hours.current!), [])

  return (
    <section className="card week-card" aria-label="Week" aria-describedby="week-keys">
      <p id="week-keys" className="sr-only">
        The arrow keys go from block to block. With Ctrl they move it, with Shift they make it longer or shorter, and Ctrl with Home takes its
        time away, Ctrl with End its day too. Enter opens it, Delete removes it.
      </p>
      <div className="week-wide" style={{ '--start': start, '--now': now ?? 0 }}>
        <div className="week-row week-heads">
          <span />
          {week.map(({ day }) => (
            <Link
              key={day}
              to="/"
              search={day === today ? {} : { day }}
              className="week-head"
              data-today={day === today ? '' : undefined}
              aria-label={`Open ${formatDay(day)}${day === today ? ', today' : ''}`}
            >
              {weekdayName(weekdayOf(day)).slice(0, 3)} <b>{Number(day.slice(8))}</b>
            </Link>
          ))}
        </div>
        <div className="week-row week-anytime">
          <span>Anytime</span>
          {week.map(({ day, anytime, chip }) => (
            <div key={day} role="group" aria-label={`${formatDay(day)}, anytime`}>
              {anytime.map((line) => (
                <AnytimeChip key={line.id} {...ofDay(day)} day={day} line={line} />
              ))}
              {chip && <i className="week-slot" />}
            </div>
          ))}
        </div>
        <div ref={hours} className="week-hours" role="region" aria-label="Hours" tabIndex={stop ? undefined : 0}>
          <div className="week-row week-grid">
            <div className="week-clock" aria-hidden="true">
              {Array.from({ length: MINUTES_PER_DAY / HOUR - 1 }, (_, i) => start + (i + 1) * HOUR).map((at) => (
                <time key={at} hidden={now !== null && Math.abs(at - now) < TOO_NEAR} style={{ '--from': at }}>
                  {clockWords(rows, clockTime(at))}
                </time>
              ))}
              {now !== null && <time className="week-now-time">{clockWords(rows, clockTime(now))}</time>}
            </div>
            {week.map((view) => (
              <DayColumn
                key={view.day}
                {...ofDay(view.day)}
                view={view}
                isToday={view.day === today}
                pulled={pulled && dayOfKey(pulled) === view.day ? pulled : undefined}
              />
            ))}
            {now !== null && <i className="week-now" style={{ '--at': at }} aria-hidden="true" />}
          </div>
        </div>
      </div>
    </section>
  )
}
