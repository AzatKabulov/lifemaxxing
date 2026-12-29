import {
  amountOn,
  dotText,
  glassesOf,
  lastLogOn,
  litres,
  logMetric,
  NOT_YET,
  removeLog,
  settingsOf,
  targetOn,
  waterWords,
  type Day,
  type Tables,
} from '@lifemaxxxing/core'
import { SlidersHorizontal } from 'lucide-react'
import { useRef, useState } from 'react'
import { burst } from '../look/effects.ts'
import { play } from '../look/sounds.ts'
import { Bar, Steps } from '../parts/Bars.tsx'
import { Button, RoundButton } from '../parts/Button.tsx'
import { Card } from '../parts/Card.tsx'
import { Chip } from '../parts/Chip.tsx'
import { Digits } from '../parts/Digits.tsx'
import { say } from '../parts/messages.ts'
import { useAct } from '../planner/useAct.ts'
import type { CardProps } from './card.ts'
import { Checks } from './Checks.tsx'
import { FoodSheet } from './FoodSheet.tsx'
import type { Basin } from './water/draw.ts'
import { Glass } from './water/Glass.tsx'

/** Only as long as nobody has a goal. The first start gives one. */
const USUAL_GOAL = 1500
/** More parts than this are too small to see. Then it is one bar. */
const MOST_PARTS = 12
/** How wide a number may get, in rem. One digit has the size of the preview. */
const WIDEST = 9
const BIG = 0.75

/** The drop of the preview. */
const Drop = () => (
  <svg viewBox="0 0 24 30" className="h-[1.875rem] w-6 flex-none" fill="currentColor" aria-hidden="true">
    <path d="M12 1C12 1 2.5 12.2 2.5 18.6a9.5 9.5 0 0 0 19 0C21.5 12.2 12 1 12 1z" />
  </svg>
)

const waterOn = (rows: Tables, day: Day) => {
  const have = amountOn(rows, 'water_ml', day) ?? 0
  const goal = targetOn(rows, 'water_ml', day)?.value ?? USUAL_GOAL
  return { have, goal, part: Math.min(1, have / goal) }
}

/** The bar in glasses. A last glass that is not a whole one is full when the goal is reached. */
function Glasses({ have, of }: { have: number; of: number }) {
  if (of > MOST_PARTS) return <Bar label="Water" tone="white" value={have / of} />
  const parts = Array.from({ length: Math.ceil(of) }, (_, i) => ({ key: String(i), value: (have - i) / Math.min(1, of - i) }))
  return <Steps parts={parts} />
}

/** Water, one glass after the other. */
export function FoodCard({ world, day, today }: CardProps) {
  const { act } = useAct()
  const { rows } = world
  const { have, goal, part } = waterOn(rows, day)
  const { glass, bottle } = settingsOf(rows, 'food')
  const [isOpen, setOpen] = useState(false)
  const water = useRef<Pick<Basin, 'pour'>>(null)
  const number = useRef<HTMLDivElement>(null)

  const isAhead = day > today
  const canUndo = !isAhead && lastLogOn(rows, 'water_ml', day) !== undefined

  const drink = (size: 'glass' | 'bottle', at: number) => {
    if (isAhead) return say(NOT_YET)
    let isReached = false
    const step = act(
      (before, after) => {
        isReached = waterOn(before.rows, day).part < 1 && waterOn(after.rows, day).part === 1
        return `Water, 1 ${size}`
      },
      (now) => logMetric(now, { metric: 'water_ml', value: settingsOf(now.rows, 'food')[size], day }),
    )
    if (!step) return
    play('pour')
    water.current?.pour(at)
    if (isReached && day === today && number.current) burst(number.current)
  }
  const takeBack = () => {
    if (!canUndo) return
    let words = ''
    act(
      () => words,
      (now) => {
        const last = lastLogOn(now.rows, 'water_ml', day)
        words = last ? `Water, ${waterWords(now.rows, last.value)} taken back` : ''
        return last ? removeLog(now, { id: last.id }) : []
      },
    )
  }

  const count = String(glassesOf(rows, have))
  const all = glassesOf(rows, goal)
  const chip = `${litres(have)} of ${litres(goal)} L`
  return (
    <Card
      className="food-card"
      title="Food and water"
      icon={<Drop />}
      aside={
        <>
          <Chip>{chip}</Chip>
          <RoundButton label="Goal and sizes" onClick={() => setOpen(true)}>
            <SlidersHorizontal className="size-4.5" />
          </RoundButton>
        </>
      }
    >
      <div className="water">
        <Glass ref={water} part={part} onTap={(at) => drink('glass', at)} />
        <div className="water-words">
          <div ref={number} className="w-fit">
            <Digits value={count} size={Math.min(BIG, WIDEST / dotText(count).columns)} label={`${count} ${count === '1' ? 'glass' : 'glasses'}`} />
          </div>
          <p>
            of {all} {all === 1 ? 'glass' : 'glasses'}
          </p>
          <p className="water-litres">{chip}</p>
        </div>
      </div>
      <div className="water-bar">
        <Glasses have={have / glass} of={goal / glass} />
      </div>
      <div className="water-buttons">
        <Button aria-disabled={isAhead} onClick={() => drink('glass', 0.4)} title={`${glass} ml`}>
          + glass
        </Button>
        <Button aria-disabled={isAhead} onClick={() => drink('bottle', 0.6)} title={`${bottle} ml`}>
          + bottle
        </Button>
        <Button aria-disabled={!canUndo} onClick={takeBack}>
          Undo
        </Button>
      </div>
      <Checks world={world} day={day} today={today} card="food" />
      <FoodSheet world={world} day={day} open={isOpen} onClose={() => setOpen(false)} />
    </Card>
  )
}
