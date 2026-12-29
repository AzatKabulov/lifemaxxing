import { addDays, monthBeside, monthOf, monthWords, profileOf, spanWords, todayOf, weekOf } from '@lifemaxxxing/core'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useMemo } from 'react'
import '../look/week.css'
import { Button, RoundButton } from '../parts/Button.tsx'
import { Pills } from '../parts/Pills.tsx'
import { usePlannerState } from '../planner/usePlanner.ts'
import { useWorld } from '../planner/useWorld.ts'
import { Waiting } from '../planner/Waiting.tsx'
import { PageHead } from '../shell/PageHead.tsx'
import { AreaFilter } from '../week/AreaFilter.tsx'
import { MonthCard } from '../week/MonthCard.tsx'
import { useWeekAddress, type WeekView } from '../week/useWeekAddress.ts'
import { WeekBoard } from '../week/WeekBoard.tsx'

const VIEWS: readonly { key: WeekView; name: string }[] = [
  { key: 'week', name: 'Week' },
  { key: 'month', name: 'Month' },
]

/** The week as a calendar, or the whole month. What is planned comes from the same rows as Today. */
export function WeekPage() {
  const world = useWorld()
  const isThere = usePlannerState(({ rows }) => rows !== null)
  const today = todayOf(world)
  const { day, view, areas, goTo, show, pick } = useWeekAddress(today)
  const weekStart = profileOf(world.rows)?.week_start
  const days = useMemo(() => weekOf(day, weekStart), [day, weekStart])
  const weeks = useMemo(() => monthOf(day, weekStart), [day, weekStart])
  const isMonth = view === 'month'
  const beside = (by: 1 | -1) => (isMonth ? monthBeside(day, by) : addDays(day, 7 * by))
  const name = isMonth ? 'Month' : 'Week'

  return (
    <>
      <PageHead small={isThere && (isMonth ? monthWords(world, day) : spanWords(world, days[0]!, days[6]!))} title="My week">
        <Pills label="View" options={VIEWS} value={view} onChange={show} />
        <div className="flex items-center gap-2">
          <RoundButton label={`${name} before`} onClick={() => goTo(beside(-1))}>
            <ChevronLeft className="size-5" />
          </RoundButton>
          <Button onClick={() => goTo(today)}>This {view}</Button>
          <RoundButton label={`${name} after`} onClick={() => goTo(beside(1))}>
            <ChevronRight className="size-5" />
          </RoundButton>
        </div>
      </PageHead>
      {isThere ? (
        <>
          <AreaFilter rows={world.rows} picked={areas} onPick={pick} />
          {isMonth ? (
            <div className="cards cards-month">
              <MonthCard world={world} weeks={weeks} day={day} today={today} areas={areas} onGoTo={goTo} />
            </div>
          ) : (
            <WeekBoard world={world} days={days} today={today} areas={areas} onGoTo={goTo} />
          )}
        </>
      ) : (
        <Waiting>
          <div className="cards cards-month">
            <div className="card quiet" />
          </div>
        </Waiting>
      )}
    </>
  )
}
