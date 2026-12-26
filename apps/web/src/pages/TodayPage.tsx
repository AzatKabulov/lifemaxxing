import { addDays, dayStartOf, formatDay, greeting, minutesOfDay, scoreOf, todayOf, weekdayName, weekdayOf, type Day, type World } from '@lifemaxxing/core'
import { useRef } from 'react'
import { CardGrid, QuietGrid } from '../cards/CardGrid.tsx'
import { DayCard } from '../day/DayCard.tsx'
import { keepBelow } from '../day/keepBelow.ts'
import { RingsCard } from '../day/RingsCard.tsx'
import { TellDay } from '../day/TellDay.tsx'
import { useOpenDay } from '../day/useOpenDay.ts'
import { Button } from '../parts/Button.tsx'
import { ScoreRing } from '../parts/Rings.tsx'
import { usePlannerState } from '../planner/usePlanner.ts'
import { useWorld } from '../planner/useWorld.ts'
import { Waiting } from '../planner/Waiting.tsx'
import { ColorPicker } from '../shell/ColorPicker.tsx'
import { PageHead } from '../shell/PageHead.tsx'

/** "Good afternoon" today, and on other days which one it is. */
function Title({ world, day, today }: { world: World; day: Day; today: Day }) {
  if (day !== today) {
    const names = new Map([
      [addDays(today, -1), 'Yesterday'],
      [addDays(today, 1), 'Tomorrow'],
    ])
    return <b className="font-medium">{names.get(day) ?? weekdayName(weekdayOf(day))}</b>
  }
  const [good, part] = greeting(minutesOfDay(world.now, world.timezone), dayStartOf(world.rows)).split(' ')
  return (
    <>
      {good} <b className="font-medium">{part}</b>
    </>
  )
}

const longDate = (day: Day, today: Day) => formatDay(day) + (day.slice(0, 4) === today.slice(0, 4) ? '' : ` ${day.slice(0, 4)}`)

export function TodayPage() {
  const world = useWorld()
  const isThere = usePlannerState(({ rows }) => rows !== null)
  const today = todayOf(world)
  const [day, open] = useOpenDay(today)
  const field = useRef<HTMLTextAreaElement>(null)

  return (
    <>
      <PageHead
        small={longDate(day, today)}
        title={<Title world={world} day={day} today={today} />}
        beside={day !== today && <Button onClick={() => open(today)}>Back to today</Button>}
      >
        <ColorPicker />
        <div className="flex items-center gap-[1.125rem] text-lg text-soft">
          Day score
          <ScoreRing score={scoreOf(world.rows, day)} />
        </div>
      </PageHead>
      {isThere ? (
        <>
          <div ref={keepBelow} className="cards cards-today">
            <DayCard world={world} day={day} today={today} onPick={open} onPlan={() => field.current?.focus()} />
            <div className="stack">
              <TellDay world={world} day={day} field={field} />
              <RingsCard world={world} day={day} />
            </div>
          </div>
          <CardGrid world={world} day={day} today={today} />
        </>
      ) : (
        <Waiting>
          <div className="cards cards-today">
            <div className="card quiet" />
            <div className="stack">
              <div className="card quiet" />
              <div className="card quiet" />
            </div>
          </div>
          <QuietGrid />
        </Waiting>
      )}
    </>
  )
}
