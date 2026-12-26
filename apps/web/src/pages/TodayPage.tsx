import { addDays, dayScoreOf, dayStartOf, formatDay, greeting, minutesOfDay, profileOf, todayOf, weekdayName, weekdayOf, type Day, type World } from '@lifemaxxing/core'
import { useRef } from 'react'
import { CardGrid, QuietGrid } from '../cards/CardGrid.tsx'
import { CheckInButton, CheckInOver, EveningCard } from '../checkin/CheckIns.tsx'
import { useCheckIn } from '../checkin/useCheckIn.ts'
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

/** "Good afternoon, Sam" today, and on other days which one it is. */
function Title({ world, day, today }: { world: World; day: Day; today: Day }) {
  if (day !== today) {
    const names = new Map([
      [addDays(today, -1), 'Yesterday'],
      [addDays(today, 1), 'Tomorrow'],
    ])
    return <b className="font-medium">{names.get(day) ?? weekdayName(weekdayOf(day))}</b>
  }
  const [good, part] = greeting(minutesOfDay(world.now, world.timezone), dayStartOf(world.rows)).split(' ')
  const name = profileOf(world.rows)?.name
  return (
    <>
      {good} <b className="font-medium">{part}</b>
      {name && <span className="wrap-anywhere">, {name}</span>}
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
  const checkIns = useCheckIn(world, day === today)

  return (
    <>
      <PageHead
        small={longDate(day, today)}
        title={<Title world={world} day={day} today={today} />}
        beside={day === today ? isThere && <CheckInButton {...checkIns} /> : <Button onClick={() => open(today)}>Back to today</Button>}
      >
        <ColorPicker isShort={Boolean(profileOf(world.rows)?.name)} />
        <div className="flex items-center gap-[1.125rem] text-lg text-soft">
          {day === today && checkIns.stands.evening === 'done' ? 'Day closed' : 'Day score'}
          <ScoreRing score={dayScoreOf(world, day)} />
        </div>
      </PageHead>
      {isThere ? (
        <>
          {day === today && <EveningCard {...checkIns} />}
          <div ref={keepBelow} className="cards cards-today">
            <DayCard world={world} day={day} today={today} onPick={open} onPlan={() => field.current?.focus()} />
            <div className="stack">
              <TellDay world={world} day={day} field={field} />
              <RingsCard world={world} day={day} />
            </div>
          </div>
          <CardGrid world={world} day={day} today={today} />
          <CheckInOver {...checkIns} world={world} />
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
