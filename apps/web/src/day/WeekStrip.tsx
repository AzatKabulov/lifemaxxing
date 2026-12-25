import { addDays, formatDay, weekdayName, weekdayOf, weekOf, type Day, type Weekday } from '@lifemaxxing/core'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useLayoutEffect, useRef, type KeyboardEvent } from 'react'
import { RoundButton } from '../parts/Button.tsx'
import { usePicked } from '../parts/usePicked.ts'

interface WeekStripProps {
  /** What is picked here, for screen readers. */
  label: string
  day: Day
  today: Day
  weekStart?: Weekday
  onPick: (day: Day) => void
}

const STEP: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }

const Words = ({ day }: { day: Day }) => (
  <>
    <small>{weekdayName(weekdayOf(day)).slice(0, 1)}</small>
    {Number(day.slice(8))}
  </>
)

/** The week around the picked day. The arrows at its ends go to the week before and after, the arrow keys go on day by day. */
export function WeekStrip({ label, day, today, weekStart, onPick }: WeekStripProps) {
  const { list, shape } = usePicked<HTMLDivElement>(day)
  /** The day that the arrow keys are on their way to. */
  const wanted = useRef<Day | null>(null)
  const week = weekOf(day, weekStart)

  useLayoutEffect(() => {
    if (wanted.current !== day) return
    wanted.current = null
    list.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus()
  }, [day, list])

  const onKeyDown = (event: KeyboardEvent) => {
    const step = STEP[event.key]
    if (!step || event.ctrlKey || event.metaKey || event.altKey) return
    event.preventDefault()
    wanted.current = addDays(day, step)
    onPick(wanted.current)
  }

  return (
    <div className="week">
      <RoundButton label="Week before" kind="quiet" onClick={() => onPick(addDays(day, -7))}>
        <ChevronLeft className="size-5" />
      </RoundButton>
      <div ref={list} className="days" role="radiogroup" aria-label={label}>
        <i key={day} className="day-glow" style={{ left: `calc(${week.indexOf(day)} * 100% / 7)` }} aria-hidden="true" />
        {week.map((one, i) => (
          <button
            key={i}
            type="button"
            role="radio"
            className="day"
            data-key={one}
            data-today={one === today ? '' : undefined}
            aria-checked={one === day}
            aria-label={formatDay(one) + (one === today ? ', today' : '')}
            tabIndex={one === day ? 0 : -1}
            onClick={() => onPick(one)}
            onKeyDown={onKeyDown}
          >
            <Words day={one} />
          </button>
        ))}
        <div ref={shape} className="picked days days-picked" aria-hidden="true">
          {week.map((one, i) => (
            <span key={i} className="day">
              <Words day={one} />
            </span>
          ))}
        </div>
      </div>
      <RoundButton label="Week after" kind="quiet" onClick={() => onPick(addDays(day, 7))}>
        <ChevronRight className="size-5" />
      </RoundButton>
    </div>
  )
}
