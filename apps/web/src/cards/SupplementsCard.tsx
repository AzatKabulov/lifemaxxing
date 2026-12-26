import { clockWords, pillOf, type HabitDay } from '@lifemaxxing/core'
import { Pill, Plus } from 'lucide-react'
import { RoundButton } from '../parts/Button.tsx'
import { Card } from '../parts/Card.tsx'
import { Chip } from '../parts/Chip.tsx'
import { Suggestions } from '../parts/Suggestions.tsx'
import type { CardProps } from './card.ts'
import { ideasOf } from './habitIdeas.ts'
import { HabitLines, useHabitsOn, useWelcome } from './HabitLines.tsx'
import { HabitSheet } from './HabitSheet.tsx'
import { habitWords } from './habitWords.ts'
import { SupplementPill } from './SupplementPill.tsx'
import { useOpened } from './useOpened.ts'

/** One line for each: its pill, name and dose, the time, and the circle. */
export function SupplementsCard(props: CardProps) {
  const { world, day, today } = props
  const { open, setOpen, onClose, plus } = useOpened()
  const all = useHabitsOn(props, 'supplements')
  const welcome = useWelcome(all.length === 0)
  const due = all.filter((one) => one.due)
  const taken = due.filter((one) => one.done).length

  const look = (one: HabitDay) => {
    const { habit, done } = one
    const time = habit.at_min !== null && clockWords(world.rows, habit.at_min)
    return {
      icon: <SupplementPill {...pillOf(habit)} />,
      note: [habit.dose, !one.due && habitWords(world.rows, one, day)].filter(Boolean).join(', '),
      aside: done ? <b className="supplement-done">Done</b> : time || undefined,
      cheer: 'rays' as const,
    }
  }
  return (
    <Card
      title="Supplements"
      icon={<Pill className="size-6" />}
      className="list-card supplements-card"
      aside={
        <>
          {due.length > 0 && (
            <Chip>
              <span>
                {taken} of {due.length}
                <span className="supplements-taken"> taken</span>
              </span>
            </Chip>
          )}
          <RoundButton ref={plus} label="New supplement" onClick={() => setOpen({ place: 'supplements' })}>
            <Plus className="size-4.5" />
          </RoundButton>
        </>
      }
    >
      {all.length === 0 && <p className="card-hint">What you take every day. Tick it when you took it.</p>}
      <div className="list-body" {...welcome.box}>
        {welcome.shows && <Suggestions world={world} offers={ideasOf(world, 'supplements', day)} />}
        <HabitLines {...props} label="Supplements" habits={all} onOpen={(id) => setOpen({ id })} look={look} />
      </div>
      <HabitSheet world={world} day={day} today={today} open={open} onClose={onClose} />
    </Card>
  )
}
