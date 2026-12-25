import type { HabitDay } from '@lifemaxxing/core'
import { Flame, ListChecks, Plus } from 'lucide-react'
import { useCallback, useState } from 'react'
import { RoundButton } from '../parts/Button.tsx'
import { Card } from '../parts/Card.tsx'
import { iconNamed } from '../parts/icons.ts'
import { Suggestions } from '../parts/Suggestions.tsx'
import type { CardProps } from './card.ts'
import type { HabitTarget } from './habitDraft.ts'
import { ideasOf } from './habitIdeas.ts'
import { HabitLines, useHabitsOn, useWelcome } from './HabitLines.tsx'
import { HabitSheet } from './HabitSheet.tsx'
import { habitIcon } from './habitWords.ts'

/** Shown from here on. One day in a row is only a day. */
const FIRST_STREAK = 2

/** How many days or weeks in a row. */
function Streak({ streak, week }: HabitDay) {
  return (
    <span className="streak" title={`${streak} ${week ? 'weeks' : 'days'} in a row`}>
      <Flame className="size-4.5" aria-hidden="true" />
      {streak}
      <span className="sr-only">{week ? 'weeks' : 'days'} in a row</span>
    </span>
  )
}

/** Everything to do regularly that has no card of its own. */
export function HabitsCard(props: CardProps) {
  const { world, day, today } = props
  const [open, setOpen] = useState<HabitTarget | null>(null)
  const onClose = useCallback(() => setOpen(null), [])
  const all = useHabitsOn(props, 'habits')
  const welcome = useWelcome(all.length === 0)

  const look = (one: HabitDay) => {
    const Icon = iconNamed(habitIcon(world.rows, one.habit))
    return {
      icon: (
        <span className="habit-icon">
          <Icon className="size-5" />
        </span>
      ),
      aside: one.streak >= FIRST_STREAK ? <Streak {...one} /> : undefined,
    }
  }
  return (
    <Card
      title="Habits"
      icon={<ListChecks className="size-6" />}
      className="list-card"
      aside={
        <RoundButton label="New habit" className="card-button" onClick={() => setOpen({ place: 'habits' })}>
          <Plus className="size-4.5" />
        </RoundButton>
      }
    >
      {all.length === 0 && <p className="card-hint">Small things you want to do again and again.</p>}
      <div className="list-body" {...welcome.box}>
        {welcome.shows && <Suggestions world={world} offers={ideasOf(world, 'habits', day)} />}
        <HabitLines {...props} label="Habits" habits={all} onOpen={(id) => setOpen({ id })} look={look} />
      </div>
      <HabitSheet world={world} day={day} today={today} open={open} onClose={onClose} />
    </Card>
  )
}
