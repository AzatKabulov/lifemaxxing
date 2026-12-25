import type { Habit } from '@lifemaxxing/core'
import { Plus } from 'lucide-react'
import { useCallback, useState } from 'react'
import { Suggestions } from '../parts/Suggestions.tsx'
import type { CardProps } from './card.ts'
import type { HabitTarget } from './habitDraft.ts'
import { ideasOf } from './habitIdeas.ts'
import { HabitLines, useHabitsOn, useWelcome } from './HabitLines.tsx'
import { HabitSheet } from './HabitSheet.tsx'

interface ChecksProps extends CardProps {
  card: NonNullable<Habit['card']>
}

/**
 * The habits of one card as lines to tick, with a way to add one at the end. While there are none, it offers a few.
 * It doesn't know on which page it is.
 */
export function Checks({ world, day, today, card }: ChecksProps) {
  const [open, setOpen] = useState<HabitTarget | null>(null)
  const onClose = useCallback(() => setOpen(null), [])
  const all = useHabitsOn({ world, day, today }, card)
  const welcome = useWelcome(all.length === 0)

  return (
    <>
      <div className="checks" {...welcome.box}>
        {welcome.shows && <Suggestions world={world} offers={ideasOf(world, card, day)} />}
        <HabitLines world={world} day={day} today={today} label="Checks" habits={all} onOpen={(id) => setOpen({ id })} />
        <button type="button" className="pill pill-add" onClick={() => setOpen({ place: card })}>
          <Plus className="size-4" />
          {all.length === 0 ? 'Your own' : 'Add'}
        </button>
      </div>
      <HabitSheet world={world} day={day} today={today} open={open} onClose={onClose} />
    </>
  )
}
