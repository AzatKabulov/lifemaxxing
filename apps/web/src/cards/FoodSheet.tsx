import {
  changeSettings,
  clockWords,
  dayWords,
  drinksOn,
  isTimeKnown,
  litres,
  minutesOfDay,
  mlFrom,
  removeLog,
  setGoal,
  settingsOf,
  stepMl,
  targetOn,
  waterWords,
  type Day,
  type Log,
  type World,
} from '@lifemaxxxing/core'
import { Trash2 } from 'lucide-react'
import { useId, useRef } from 'react'
import { flushSync } from 'react-dom'
import { Button, RoundButton } from '../parts/Button.tsx'
import { Caption } from '../parts/Field.tsx'
import { Sheet } from '../parts/Layer.tsx'
import { StepField } from '../parts/StepField.tsx'
import { useDraft } from '../parts/useDraft.ts'
import { useAct } from '../planner/useAct.ts'

interface FoodSheetProps {
  world: World
  day: Day
  open: boolean
  onClose: () => void
}

/** All of it in ml. */
interface Amounts {
  goal: number
  glass: number
  bottle: number
}

/** The day belongs to what is typed: another one can open under the sheet, with "Back" or at the start of a new day. */
interface Typed extends Amounts {
  day: Day
}

const BIGGEST = { goal: 10_000, glass: 2000, bottle: 5000 } as const
const readUpTo = (most: number) => (text: string) => {
  const ml = mlFrom(text)
  return ml !== null && ml <= most ? ml : null
}

/** The goal, the sizes, and everything that was drunk on the open day. */
export function FoodSheet({ world, day: openDay, open, onClose }: FoodSheetProps) {
  const { tell } = useAct()
  const form = useId()
  const { rows } = world
  const { fields, setFields, close, onSubmit } = useDraft<Typed>({
    id: open ? 'food' : null,
    isThere: open,
    onClose,
    save({ day: typedFor, goal, ...sizes }) {
      const words = goal && Object.keys(sizes).length === 0 ? `Your goal is ${litres(goal)} L now` : 'Food and water changed'
      tell(words, (now) => [
        ...(goal ? setGoal(now, { metric: 'water_ml', value: goal, day: typedFor }) : []),
        ...changeSettings(now, { key: 'food', settings: sizes }),
      ])
    },
  })

  const changed: Partial<Typed> = fields
  // Until it is closed, the whole sheet stays with that day.
  const day = changed.day ?? openDay
  const saved: Amounts = { goal: targetOn(rows, 'water_ml', day)?.value ?? 0, ...settingsOf(rows, 'food') }
  const size = (label: string, name: keyof Amounts, step: number, write: (ml: number) => string, example: string) => (
    <StepField
      label={label}
      steps={[`${label}, less`, `${label}, more`]}
      value={changed[name] ?? saved[name]}
      write={write}
      read={readUpTo(BIGGEST[name])}
      step={(value, by) => Math.min(BIGGEST[name], stepMl(value ?? 0, by, step))}
      onChange={(ml) => ml !== null && setFields({ ...changed, day, [name]: ml })}
      problem={`That is not an amount. Try ${example}`}
    />
  )

  return (
    <Sheet
      open={open}
      onClose={close}
      title="Food and water"
      actions={
        <Button kind="strong" type="submit" form={form} className="ml-auto">
          OK
        </Button>
      }
    >
      <form id={form} className="grid gap-5" onSubmit={onSubmit}>
        {size('Goal for a day', 'goal', 250, (ml) => `${litres(ml)} L`, '1.5 L')}
        <div className="grid grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] gap-x-5 gap-y-3">
          {size('One glass', 'glass', 50, (ml) => `${ml} ml`, '250 ml')}
          {size('One bottle', 'bottle', 50, (ml) => `${ml} ml`, '500 ml')}
        </div>
      </form>
      <Drinks world={world} day={day} />
    </Sheet>
  )
}

/** One after the other, each with a way to take it back. */
function Drinks({ world, day }: { world: World; day: Day }) {
  const { tell } = useAct()
  const { rows, timezone } = world
  const list = useRef<HTMLUListElement>(null)
  const heading = useId()
  const drinks = drinksOn(rows, day)
  const when = dayWords(world, day)

  const timeOf = (drink: Log) => (isTimeKnown(drink) ? clockWords(rows, minutesOfDay(new Date(drink.at), timezone)) : '')
  const remove = (drink: Log, place: number) => {
    flushSync(() => tell(`Water, ${waterWords(rows, drink.value)} removed`, (now) => removeLog(now, { id: drink.id })))
    // The keys go on with the next one. After the last one they go back to the list itself.
    const buttons = list.current?.querySelectorAll('button') ?? []
    ;(buttons[Math.min(place, buttons.length - 1)] ?? list.current)?.focus({ preventScroll: true })
  }

  return (
    <section className="mt-7" aria-labelledby={heading}>
      <Caption id={heading}>Water {when}</Caption>
      <ul ref={list} className="drinks outline-none" tabIndex={-1}>
        {drinks.map((drink, i) => {
          const name = waterWords(rows, drink.value)
          return (
            <li key={drink.id} className="line" data-timed="">
              <time>{timeOf(drink)}</time>
              <span>
                {name}
                {!name.endsWith('ml') && <small>{drink.value} ml</small>}
              </span>
              {/* After the first click of a double click the next drink is already under the mouse. */}
              <RoundButton label={`Remove ${name}`} kind="quiet" onClick={({ detail }) => detail < 2 && remove(drink, i)}>
                <Trash2 className="size-5" />
              </RoundButton>
            </li>
          )
        })}
        {drinks.length === 0 && <li className="py-2 text-lg">Nothing yet.</li>}
      </ul>
    </section>
  )
}
