import type { Habit } from '@lifemaxxxing/core'
import { Plus } from 'lucide-react'
import { onePress } from '../parts/Button.tsx'
import { Suggestions } from '../parts/Suggestions.tsx'
import type { CardProps } from './card.ts'
import { ideasOf } from './habitIdeas.ts'
import { HabitLines, useHabitsOn, useWelcome } from './HabitLines.tsx'
import { HabitSheet } from './HabitSheet.tsx'
import { useOpened } from './useOpened.ts'

interface ChecksProps extends CardProps {
  card: NonNullable<Habit['card']>
  /** What it is for. It stands above the suggestions, as long as they are there. */
  hint?: string
}

/**
 * The habits of one card as lines to tick, with a way to add one at the end. While there are none, it offers a few.
 * It doesn't know on which page it is.
 */
export function Checks({ world, day, today, card, hint }: ChecksProps) {
  const { open, setOpen, onClose, plus } = useOpened()
  const all = useHabitsOn({ world, day, today }, card)
  const welcome = useWelcome(all.length === 0)

  return (
    <>
      {hint && welcome.shows && <p className="card-hint">{hint}</p>}
      <div className="checks" {...welcome.box}>
        {welcome.shows && <Suggestions world={world} offers={ideasOf(world, card, day)} />}
        <HabitLines world={world} day={day} today={today} label="Checks" habits={all} onOpen={(id) => setOpen({ id })} />
        <button ref={plus} type="button" className="pill pill-add" onKeyDown={onePress} onClick={() => setOpen({ place: card })}>
          <Plus className="size-4" />
          {all.length === 0 ? 'Your own' : 'Add'}
        </button>
      </div>
      <HabitSheet world={world} day={day} today={today} open={open} onClose={onClose} />
    </>
  )
}
