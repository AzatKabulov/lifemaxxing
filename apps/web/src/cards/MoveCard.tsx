import {
  amountOn,
  dotText,
  lengthFrom,
  lengthWords,
  moveNow,
  movesOf,
  numberFrom,
  setMetric,
  targetOn,
  type Move,
} from '@lifemaxxxing/core'
import { Check, Footprints, Plus, SlidersHorizontal } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { pop } from '../look/effects.ts'
import { play } from '../look/sounds.ts'
import { Bar } from '../parts/Bars.tsx'
import { RoundButton } from '../parts/Button.tsx'
import { Card } from '../parts/Card.tsx'
import { Digits } from '../parts/Digits.tsx'
import { say } from '../parts/messages.ts'
import { StepField } from '../parts/StepField.tsx'
import { useRest } from '../parts/useRest.ts'
import type { CardProps } from './card.ts'
import { Checks } from './Checks.tsx'
import { GoalSheet, type GoalField } from './GoalSheet.tsx'
import { NotYet } from './NotYet.tsx'
import { useReach } from './useReach.ts'

const stepsWords = (steps: number) => (steps === 1 ? '1 step' : `${steps} steps`)

const GOALS: GoalField[] = [
  { metric: 'steps', label: 'Steps a day', step: 500, most: 100_000, write: stepsWords },
  { metric: 'workout_min', label: 'Workout a day', step: 15, most: 600, write: lengthWords, read: lengthFrom },
]
const STEP = 500
const MOST_STEPS = 200_000
/** The dots of a number: how big they may get, and how wide all of them together. (rem) */
const BIG = 0.75
const WIDEST = 12

const readSteps = (text: string) => {
  const steps = numberFrom(text)
  return steps !== null && steps <= MOST_STEPS ? steps : null
}

/** "30 min workout", and with a goal "30 of 45 min workout". */
function workoutWords(minutes: number, goal: number | undefined): string {
  if (!goal) return minutes > 0 ? `${lengthWords(minutes)} workout` : 'No workout yet'
  const isShort = minutes < 120 && goal < 120
  return `${isShort ? minutes : lengthWords(minutes)} of ${lengthWords(goal)} workout`
}

/** Steps, and one tap for a walk, a run, the gym or yoga. */
export function MoveCard({ world, day, today }: CardProps) {
  const reach = useReach(day, today)
  const { rows } = world
  const [isOpen, setOpen] = useState(false)
  const number = useRef<HTMLDivElement>(null)
  const workout = useRef<HTMLParagraphElement>(null)

  const saved = amountOn(rows, 'steps', day)
  const { moved, move, rest } = useRest<number>({
    id: day,
    save(value) {
      if (value !== saved) reach({ metric: 'steps', number, words: stepsWords(value), make: (now) => setMetric(now, { metric: 'steps', value, day }) })
    },
  })
  const steps = moved ?? saved
  const goal = targetOn(rows, 'steps', day)?.value

  const pills = useMemo(() => movesOf(world, day), [world, day])
  const tap = (word: Move, pill: Element) => {
    let problem: string | null = null
    const step = reach({
      metric: 'workout_min',
      number: workout,
      words: `${word} done`,
      make(now) {
        const meant = moveNow(now, { word, day })
        problem = meant.problem
        return meant.changes
      },
    })
    if (step) {
      play('tick')
      pop(pill, '+1')
    } else if (problem) say(problem)
  }

  const count = String(steps ?? 0)
  return (
    <Card
      className="move-card"
      title="Move my body"
      icon={<Footprints className="size-6" />}
      aside={
        <RoundButton label="Goals for moving" onClick={() => setOpen(true)}>
          <SlidersHorizontal className="size-4.5" />
        </RoundButton>
      }
    >
      <NotYet isAhead={day > today} className="moving">
        <div className="steps">
          <div>
            <div ref={number} className="w-fit">
              <Digits value={count} size={Math.min(BIG, WIDEST / dotText(count).columns)} label={stepsWords(steps ?? 0)} />
            </div>
            <p>{goal ? `of ${stepsWords(goal)}` : 'steps'}</p>
          </div>
          <StepField
            label="Steps"
            isLabelHidden
            steps={[`${STEP} steps less`, `${STEP} steps more`]}
            value={steps}
            write={String}
            read={readSteps}
            step={(value, by) => Math.min(MOST_STEPS, Math.max(0, (value ?? 0) + by * STEP))}
            onChange={(value, isHeld) => value !== null && move(() => value, isHeld)}
            onRest={rest}
            problem="That is not a number. Try 6000"
            empty="0"
          />
        </div>
        {goal && <Bar label="Steps" value={(steps ?? 0) / goal} tone="white" />}
        <div className="moves" role="group" aria-label="Done with one tap">
          {pills.map(({ word, length, isDone }) => (
            <button key={word} type="button" className="pill" data-done={isDone ? '' : undefined} onClick={(event) => tap(word, event.currentTarget)}>
              {isDone ? <Check className="size-4" /> : <Plus className="size-4" />}
              {word}
              {length !== null && <small>{lengthWords(length)}</small>}
              {isDone && <span className="sr-only">done</span>}
            </button>
          ))}
        </div>
        <p ref={workout} className="workout">
          {workoutWords(amountOn(rows, 'workout_min', day) ?? 0, targetOn(rows, 'workout_min', day)?.value)}
        </p>
      </NotYet>
      <Checks world={world} day={day} today={today} card="move" />
      <GoalSheet world={world} day={day} open={isOpen} onClose={() => setOpen(false)} title="Move my body" goals={GOALS} />
    </Card>
  )
}
