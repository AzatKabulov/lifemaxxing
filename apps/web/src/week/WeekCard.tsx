import {
  anytimeOn,
  blocksOn,
  clockTime,
  clockWords,
  dayStartOf,
  formatDay,
  linesOf,
  MINUTES_PER_DAY,
  nowOf,
  weekdayName,
  weekdayOf,
  type Day,
  type World,
} from '@lifemaxxing/core'
import { Link } from '@tanstack/react-router'
import { useEffectEvent, useLayoutEffect, useMemo, useRef } from 'react'
import { AnytimeChip, DayColumn } from './DayColumn.tsx'
import { useLineSheets } from './useLineSheets.tsx'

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
  days: readonly Day[]
  today: Day
}

/** The week as a calendar: a head for each day, what has no time, and below it the hours, which scroll by themselves. */
export function WeekCard({ world, days, today }: WeekCardProps) {
  const { rows } = world
  const { open, sheets } = useLineSheets(world, today)
  const start = dayStartOf(rows)
  const now = days.includes(today) ? nowOf(world) : null
  const hours = useRef<HTMLDivElement>(null)

  const week = useMemo(
    () =>
      days.map((day) => {
        const lines = linesOf(rows, day)
        return { day, blocks: blocksOn(rows, lines), anytime: anytimeOn(lines) }
      }),
    [rows, days],
  )

  const goToNow = useEffectEvent((box: HTMLElement) => {
    const topOf = (minutes: number) => ((minutes - start) / MINUTES_PER_DAY) * box.scrollHeight
    box.scrollTop = Math.max(topOf(OPENS_AT), now === null ? 0 : topOf(now) - box.clientHeight * NOW_AT)
  })
  useLayoutEffect(() => goToNow(hours.current!), [])

  return (
    <section className="card week-card" aria-label="Week">
      <div className="week-wide" style={{ '--start': start, '--now': now ?? 0 }}>
        <div className="week-row week-heads">
          <span />
          {days.map((day) => (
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
          {week.map(({ day, anytime }) => (
            <div key={day} role="group" aria-label={`${formatDay(day)}, anytime`}>
              {anytime.map((line) => (
                <AnytimeChip key={line.id} rows={rows} day={day} line={line} onOpen={open} />
              ))}
            </div>
          ))}
        </div>
        {/* oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- the keys scroll it */}
        <div ref={hours} className="week-hours" role="region" aria-label="Hours" tabIndex={0}>
          <div className="week-row week-grid">
            <div className="week-clock" aria-hidden="true">
              {Array.from({ length: MINUTES_PER_DAY / HOUR - 1 }, (_, i) => start + (i + 1) * HOUR).map((at) => (
                <time key={at} hidden={now !== null && Math.abs(at - now) < TOO_NEAR} style={{ '--from': at }}>
                  {clockWords(rows, clockTime(at))}
                </time>
              ))}
              {now !== null && <time className="week-now-time">{clockWords(rows, clockTime(now))}</time>}
            </div>
            {week.map(({ day, blocks }) => (
              <DayColumn key={day} rows={rows} day={day} isToday={day === today} blocks={blocks} onOpen={open} />
            ))}
            {now !== null && <i className="week-now" style={{ '--at': days.indexOf(today) }} aria-hidden="true" />}
          </div>
        </div>
      </div>
      {sheets}
    </section>
  )
}
