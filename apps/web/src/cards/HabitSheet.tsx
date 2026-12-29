import { livesOn, type Day, type World } from '@lifemaxxxing/core'
import { useId, useRef } from 'react'
import { Button } from '../parts/Button.tsx'
import { Sheet } from '../parts/Layer.tsx'
import { useDraft } from '../parts/useDraft.ts'
import { useAct } from '../planner/useAct.ts'
import { addedIn, changesFor, type HabitTarget, type SheetFields } from './habitDraft.ts'
import { placeOf, type HabitPlace } from './habitIdeas.ts'
import { HabitInputs } from './HabitInputs.tsx'
import { useHabitActs } from './useHabitActs.ts'

interface HabitSheetProps {
  world: World
  /** A new one begins on this day, and what is removed ends there. */
  day: Day
  today: Day
  open: HabitTarget | null
  onClose: () => void
}

const TITLES: Record<HabitPlace, string> = {
  habits: 'New habit',
  supplements: 'New supplement',
  quit: 'Something to quit',
  food: 'New check',
  sleep: 'New check',
  move: 'New check',
  people: 'New check',
  calm: 'New check',
}
/**
 * Everything about one habit, supplement, check or thing to quit. There is no save button to forget: closing it keeps
 * what was changed. A new one is added when it has a name, and without one nothing happens.
 */
export function HabitSheet({ world, day, today, open, onClose }: HabitSheetProps) {
  const { act, tell } = useAct()
  const { remove } = useHabitActs(day, today)
  const form = useId()
  const habit = open && 'id' in open ? world.rows.habits.get(open.id) : undefined
  const isThere = open !== null && (!('id' in open) || (habit !== undefined && livesOn(habit, day)))
  const place = habit ? placeOf(habit) : open && 'place' in open ? open.place : 'habits'
  /** Leaving the page has added the new one already. From then on it is changed, or it would be there twice. */
  const added = useRef<{ open: HabitTarget; id: string } | null>(null)

  const { fields, setFields, close, drop, onSubmit } = useDraft<SheetFields>({
    id: open && ('id' in open ? open.id : 'new'),
    isThere,
    onClose,
    save(next, says) {
      if (!open) return
      const target = added.current?.open === open ? { id: added.current.id } : open
      const isNew = !('id' in target)
      const name = next.name?.trim() || habit?.name
      const step = (says ? tell : act)(`${name} ${isNew ? 'added' : 'changed'}`, (now) => changesFor(now, target, next, day))
      const id = isNew && step && addedIn(step.changes)
      if (id) added.current = { open, id }
    },
  })

  return (
    <Sheet
      open={isThere}
      onClose={close}
      title={habit?.name ?? TITLES[place]}
      actions={
        <>
          {habit && (
            <Button
              onClick={() => {
                remove(habit)
                drop()
              }}
            >
              Remove
            </Button>
          )}
          <Button kind="strong" type="submit" form={form} className="ml-auto">
            {habit ? 'OK' : 'Add'}
          </Button>
        </>
      }
    >
      {open && (
        <form key={habit?.id ?? 'new'} id={form} className="grid gap-5" onSubmit={onSubmit}>
          <HabitInputs world={world} day={day} place={place} open={open} fields={fields} onChange={setFields} />
        </form>
      )}
    </Sheet>
  )
}
