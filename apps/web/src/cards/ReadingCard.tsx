import { amountOn, countMore, targetOn } from '@lifemaxxxing/core'
import { BookOpen, SlidersHorizontal } from 'lucide-react'
import { useRef, useState } from 'react'
import { play } from '../look/sounds.ts'
import { Bar } from '../parts/Bars.tsx'
import { Button, RoundButton } from '../parts/Button.tsx'
import { Card } from '../parts/Card.tsx'
import { Counter } from '../parts/Counter.tsx'
import { useRest } from '../parts/useRest.ts'
import type { CardProps } from './card.ts'
import { GoalSheet, type GoalField } from './GoalSheet.tsx'
import { NotYet } from './NotYet.tsx'
import { useReach } from './useReach.ts'

const pagesWords = (count: number) => (count === 1 ? '1 page' : `${count} pages`)

const GOALS: GoalField[] = [{ metric: 'pages', label: 'Pages a day', step: 5, most: 5000, write: pagesWords }]
const MANY = 10

/** Pages, one by one or ten at once. */
export function ReadingCard({ world, day, today }: CardProps) {
  const reach = useReach(day, today)
  const [isOpen, setOpen] = useState(false)
  const number = useRef<HTMLDivElement>(null)

  const count = (by: number) =>
    reach({
      metric: 'pages',
      number,
      words: by < 0 ? `${pagesWords(-by)} less` : pagesWords(by),
      make: (now) => countMore(now, { metric: 'pages', by, day }),
    })
  // While a button is held only the number runs. Letting go is one step.
  const { moved, move, rest } = useRest<number>({ id: day, save: (by) => by !== 0 && count(by) })

  const saved = Math.max(0, amountOn(world.rows, 'pages', day) ?? 0)
  const pages = Math.max(0, saved + (moved ?? 0))
  const goal = targetOn(world.rows, 'pages', day)?.value
  return (
    <Card
      className="reading-card"
      title="Reading"
      icon={<BookOpen className="size-6" />}
      aside={
        <RoundButton label="Goal for reading" onClick={() => setOpen(true)}>
          <SlidersHorizontal className="size-4.5" />
        </RoundButton>
      }
    >
      <NotYet isAhead={day > today} className="reading">
        <div ref={number}>
          <Counter label="pages" write={pagesWords} value={pages} onStep={(change) => move((before) => (before ?? 0) + change, true)} onRest={rest}>
            {goal ? `of ${pagesWords(goal)}` : 'pages'}
          </Counter>
        </div>
        {goal && <Bar label="Pages" value={pages / goal} tone="white" />}
        <Button
          onClick={() => {
            if (count(MANY)) play('tick')
          }}
        >
          + {MANY} pages
        </Button>
      </NotYet>
      <GoalSheet world={world} day={day} open={isOpen} onClose={() => setOpen(false)} title="Reading" goals={GOALS} />
    </Card>
  )
}
