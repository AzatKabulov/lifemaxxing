import { profileOf, type Day, type World } from '@lifemaxxing/core'
import { useState } from 'react'
import { Card } from '../parts/Card.tsx'
import { DayList } from './DayList.tsx'
import { LineSheet } from './LineSheet.tsx'
import { NextUp } from './NextUp.tsx'
import { WeekStrip } from './WeekStrip.tsx'

interface DayCardProps {
  world: World
  day: Day
  today: Day
  onPick: (day: Day) => void
  onPlan: () => void
}

/** The big card: the week, what comes next, and the lines of the open day. */
export function DayCard({ world, day, today, onPick, onPlan }: DayCardProps) {
  const [opened, setOpened] = useState<string | null>(null)
  /** On a day that is over it is open from the start: what was done is all there is to see. */
  const [showsDone, setShowsDone] = useState<boolean | null>(null)
  return (
    <>
      <Card label="Day list" className="day-card">
        <WeekStrip label="Open day" day={day} today={today} weekStart={profileOf(world.rows)?.week_start} onPick={onPick} />
        {day === today && <NextUp world={world} />}
        <DayList
          key={day}
          world={world}
          day={day}
          isOver={day < today}
          showsDone={showsDone ?? day < today}
          onShowDone={setShowsDone}
          onOpen={({ item }) => setOpened(item?.id ?? null)}
          onPlan={onPlan}
        />
      </Card>
      <LineSheet world={world} id={opened} onClose={() => setOpened(null)} />
    </>
  )
}
