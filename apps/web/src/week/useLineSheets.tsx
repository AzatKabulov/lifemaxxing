import type { Day, Line, World } from '@lifemaxxxing/core'
import { useCallback, useState, type ReactNode } from 'react'
import type { HabitTarget } from '../cards/habitDraft.ts'
import { HabitSheet } from '../cards/HabitSheet.tsx'
import { HabitGroup } from '../day/HabitGroup.tsx'
import { LineSheet } from '../day/LineSheet.tsx'

/** The same sheets as on Today: for something to do, for a habit, and for supplements that are taken together. */
export function useLineSheets(world: World, today: Day): { open: (line: Line, day: Day) => void; sheets: ReactNode } {
  const [item, setItem] = useState<string | null>(null)
  const [habit, setHabit] = useState<HabitTarget | null>(null)
  const [group, setGroup] = useState<readonly string[] | null>(null)
  const [day, setDay] = useState(today)
  const closeHabit = useCallback(() => setHabit(null), [])

  const open = useCallback((line: Line, on: Day) => {
    setDay(on)
    if (line.item) setItem(line.item.id)
    else if (line.habits.length === 1) setHabit({ id: line.habits[0]!.id })
    else setGroup(line.habits.map(({ id }) => id))
  }, [])

  return {
    open,
    sheets: (
      <>
        <LineSheet world={world} id={item} onClose={() => setItem(null)} />
        <HabitGroup world={world} day={day} today={today} ids={group} onOpen={(id) => setHabit({ id })} onClose={() => setGroup(null)} />
        <HabitSheet world={world} day={day} today={today} open={habit} onClose={closeHabit} />
      </>
    ),
  }
}
