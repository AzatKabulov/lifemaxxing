import { changeNight, clockWords, nightWith, sleepGoalOn, type SleepGoal } from '@lifemaxxxing/core'
import { SlidersHorizontal } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { RoundButton } from '../parts/Button.tsx'
import { Card } from '../parts/Card.tsx'
import { Chip } from '../parts/Chip.tsx'
import { Dial } from '../parts/Dial.tsx'
import { useAct } from '../planner/useAct.ts'
import type { CardProps } from './card.ts'
import { Checks } from './Checks.tsx'
import { NotYet } from './NotYet.tsx'
import { goalWords, SleepSheet, sleepWords } from './SleepSheet.tsx'

/** The moon of the preview. It fills only a part of its box, so the box reaches out a little and takes as much room as other icons. */
const Moon = () => (
  <svg viewBox="0 0 24 24" className="-mx-1 size-8 flex-none" fill="currentColor" aria-hidden="true">
    <path d="M20.5 14.6A8.6 8.6 0 0 1 9.4 3.5a8.8 8.8 0 1 0 11.1 11.1z" />
  </svg>
)

function chipOf(minutes: number, goal: SleepGoal): ReactNode {
  if (minutes < goal.from)
    return (
      <span>
        Under <span className="sleep-your">your </span>goal
      </span>
    )
  return minutes > goal.to ? 'Long night' : 'On track'
}

/** The night that ended on the open day. */
export function SleepCard({ world, day, today }: CardProps) {
  const { act } = useAct()
  const { rows } = world
  const [isOpen, setOpen] = useState(false)
  /** Where the dial is while it moves. The words below it and the chip go along. */
  const [moving, setMoving] = useState<{ day: string; minutes: number } | null>(null)

  const goal = sleepGoalOn(rows, day)
  const saved = nightWith(rows, { day })
  const night = moving?.day === day ? nightWith(rows, { day, minutes: moving.minutes }) : saved
  const { minutes, from, to } = night
  const isAhead = day > today

  return (
    <Card
      className="sleep-card"
      title="Sleep"
      icon={<Moon />}
      aside={
        <>
          {minutes !== null && <Chip>{chipOf(minutes, goal)}</Chip>}
          <RoundButton label="Goal and times" onClick={() => setOpen(true)}>
            <SlidersHorizontal className="size-4.5" />
          </RoundButton>
        </>
      }
    >
      <NotYet isAhead={isAhead}>
        <Dial
          label="Sleep"
          id={day}
          minutes={saved.minutes}
          goal={goal}
          onMove={(next) => setMoving(next === null ? null : { day, minutes: next })}
          onChange={(next) => act(`Sleep, ${sleepWords(next)}`, (now) => changeNight(now, { day, minutes: next }))}
        />
      </NotYet>
      <div className="sleep-words">
        {minutes !== null && from !== null && to !== null ? (
          <span>{minutes === 0 ? 'No sleep' : `${clockWords(rows, from)} to ${clockWords(rows, to)}`}</span>
        ) : (
          !isAhead && (
            <button type="button" className="sleep-times" onClick={() => setOpen(true)}>
              Add the times
            </button>
          )
        )}
        <span className="ml-auto">Goal: {goalWords(goal)}</span>
      </div>
      <Checks world={world} day={day} today={today} card="sleep" />
      <SleepSheet world={world} day={day} open={isOpen} onClose={() => setOpen(false)} />
    </Card>
  )
}
