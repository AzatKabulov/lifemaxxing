import { profileOf, type Day, type Line, type World } from '@lifemaxxing/core'
import { useCallback, useState } from 'react'
import type { HabitTarget } from '../cards/habitDraft.ts'
import { HabitSheet } from '../cards/HabitSheet.tsx'
import { Card } from '../parts/Card.tsx'
import { DayList } from './DayList.tsx'
import { DayNotes } from './DayNotes.tsx'
import { HabitGroup } from './HabitGroup.tsx'
import { LineSheet } from './LineSheet.tsx'
import { MovedOn } from './MovedOn.tsx'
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
  const [habit, setHabit] = useState<HabitTarget | null>(null)
  const [group, setGroup] = useState<readonly string[] | null>(null)
  const closeHabit = useCallback(() => setHabit(null), [])
  /** On a day that is over it is open from the start: what was done is all there is to see. */
  const [showsDone, setShowsDone] = useState<boolean | null>(null)

  const open = ({ item, habits }: Line) => {
    if (item) setOpened(item.id)
    else if (habits.length === 1) setHabit({ id: habits[0]!.id })
    else setGroup(habits.map(({ id }) => id))
  }

  return (
    <>
      <Card label="Day list" className="day-card">
        <WeekStrip label="Open day" day={day} today={today} weekStart={profileOf(world.rows)?.week_start} onPick={onPick} />
        {day === today && <NextUp world={world} />}
        <DayList
          key={day}
          world={world}
          day={day}
          today={today}
          showsDone={showsDone ?? day < today}
          onShowDone={setShowsDone}
          onOpen={open}
          onPlan={onPlan}
        />
        <MovedOn world={world} day={day} />
        <DayNotes world={world} day={day} />
      </Card>
      <LineSheet world={world} id={opened} onClose={() => setOpened(null)} />
      <HabitGroup world={world} day={day} today={today} ids={group} onOpen={(id) => setHabit({ id })} onClose={() => setGroup(null)} />
      <HabitSheet world={world} day={day} today={today} open={habit} onClose={closeHabit} />
    </>
  )
}
