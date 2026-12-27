import { addDays, profileOf, spanWords, todayOf, weekOf } from '@lifemaxxing/core'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useMemo } from 'react'
import '../look/week.css'
import { Button, RoundButton } from '../parts/Button.tsx'
import { usePlannerState } from '../planner/usePlanner.ts'
import { useWorld } from '../planner/useWorld.ts'
import { Waiting } from '../planner/Waiting.tsx'
import { PageHead } from '../shell/PageHead.tsx'
import { useOpenWeek } from '../week/useOpenWeek.ts'
import { WeekCard } from '../week/WeekCard.tsx'

/** The week as a calendar. What is planned comes from the same rows as Today. */
export function WeekPage() {
  const world = useWorld()
  const isThere = usePlannerState(({ rows }) => rows !== null)
  const today = todayOf(world)
  const [day, open] = useOpenWeek(today)
  const weekStart = profileOf(world.rows)?.week_start
  const days = useMemo(() => weekOf(day, weekStart), [day, weekStart])

  return (
    <>
      <PageHead small={isThere && spanWords(world, days[0]!, days[6]!)} title="My week">
        <div className="flex items-center gap-2">
          <RoundButton label="Week before" onClick={() => open(addDays(day, -7))}>
            <ChevronLeft className="size-5" />
          </RoundButton>
          <Button onClick={() => open(today)}>This week</Button>
          <RoundButton label="Week after" onClick={() => open(addDays(day, 7))}>
            <ChevronRight className="size-5" />
          </RoundButton>
        </div>
      </PageHead>
      {isThere ? (
        <div className="cards cards-week">
          <WeekCard world={world} days={days} today={today} />
        </div>
      ) : (
        <Waiting>
          <div className="cards cards-week">
            <div className="card quiet" />
          </div>
        </Waiting>
      )}
    </>
  )
}
