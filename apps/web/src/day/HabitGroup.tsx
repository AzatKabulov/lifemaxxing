import { habitOn, habitsOf, pillOf, type Day, type HabitDay, type World } from '@lifemaxxxing/core'
import { HabitLines } from '../cards/HabitLines.tsx'
import { SupplementPill } from '../cards/SupplementPill.tsx'
import { Button } from '../parts/Button.tsx'
import { Sheet } from '../parts/Layer.tsx'

interface HabitGroupProps {
  world: World
  day: Day
  today: Day
  /** The supplements of one line. */
  ids: readonly string[] | null
  onOpen: (id: string) => void
  onClose: () => void
}

const look = ({ habit }: HabitDay) => ({
  icon: <SupplementPill {...pillOf(habit)} />,
  note: habit.dose ?? undefined,
  cheer: 'rays' as const,
})

/** Supplements at the same time are one line of the day. Here each one can be ticked, and opened, by itself. */
export function HabitGroup({ world, day, today, ids, onOpen, onClose }: HabitGroupProps) {
  const habits = habitsOf(world.rows, day).filter(({ id }) => ids?.includes(id))
  return (
    <Sheet
      open={habits.length > 0}
      onClose={onClose}
      title={habits.map(({ name }) => name).join(', ')}
      actions={
        <Button kind="strong" className="ml-auto" onClick={onClose}>
          OK
        </Button>
      }
    >
      <div className="list-card supplements-card">
        <HabitLines
          world={world}
          day={day}
          today={today}
          label="Taken together"
          habits={habits.map((habit) => habitOn(world.rows, habit, day, today))}
          onOpen={onOpen}
          look={look}
        />
      </div>
    </Sheet>
  )
}
