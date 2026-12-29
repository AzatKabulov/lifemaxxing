import {
  changeNight,
  clockFrom,
  clockWords,
  dayWords,
  fitGoal,
  formatLength,
  LONGEST_NIGHT,
  nightWith,
  setGoal,
  sleepFrom,
  sleepGoalOn,
  stepClock,
  stepLength,
  todayOf,
  type Day,
  type SleepGoal,
  type World,
} from '@lifemaxxxing/core'
import { useId } from 'react'
import { Button } from '../parts/Button.tsx'
import { Caption } from '../parts/Field.tsx'
import { Sheet } from '../parts/Layer.tsx'
import { StepField } from '../parts/StepField.tsx'
import { useDraft } from '../parts/useDraft.ts'
import { useAct } from '../planner/useAct.ts'

export const sleepWords = (minutes: number) => (minutes === 0 ? 'none' : formatLength(minutes))

/** "7 to 9 hours", or "7:30 to 9 hours". */
export function goalWords({ from, to }: SleepGoal): string {
  const [start, end] = [from, to].map((minutes) => {
    const rest = minutes % 60
    return Math.floor(minutes / 60) + (rest === 0 ? '' : `:${String(rest).padStart(2, '0')}`)
  })
  return `${start} to ${end} hours`
}

/** `from` and `to` are the times of the night. The goal is what the owner typed, before it is made to fit. */
interface SleepFields {
  from?: number
  to?: number
  least?: number
  most?: number
}

/** The day belongs to what is typed: another one can open under the sheet, with "Back" or when a new day begins. */
interface Typed {
  day: Day
  said: SleepFields
}

interface SleepSheetProps {
  world: World
  day: Day
  open: boolean
  onClose: () => void
}

/** A night that nobody knows anything about. The first press on plus or minus begins here. */
const USUAL = { from: 23 * 60, to: 7 * 60 }

/** When the owner fell asleep and got up, and how much sleep is the goal. */
export function SleepSheet({ world, day: openDay, open, onClose }: SleepSheetProps) {
  const { tell } = useAct()
  const form = useId()
  const { rows } = world
  const today = todayOf(world)

  const { fields, setFields, close, onSubmit } = useDraft<Typed>({
    id: open ? 'sleep' : null,
    isThere: open,
    onClose,
    save({ day: typedFor, said: { from, to, least, most } }) {
      const isGoal = least !== undefined || most !== undefined
      const isNight = from !== undefined || to !== undefined
      const goalWith = (now: World) => {
        const old = sleepGoalOn(now.rows, typedFor)
        return fitGoal({ from: least ?? old.from, to: most ?? old.to })
      }
      tell(
        (_before, after) => {
          if (isGoal && isNight) return 'Sleep changed'
          if (isGoal) return `Your goal is ${goalWords(sleepGoalOn(after.rows, typedFor))} now`
          const night = nightWith(after.rows, { day: typedFor })
          return `Sleep, ${clockWords(after.rows, night.from!)} to ${clockWords(after.rows, night.to!)}`
        },
        (now) => {
          const goal = goalWith(now)
          return [
            ...(isGoal ? setGoal(now, { metric: 'sleep_min', value: goal.from, value_to: goal.to, day: typedFor }) : []),
            ...(isNight ? changeNight(now, { day: typedFor, from, to }) : []),
          ]
        },
      )
    },
  })

  // Until it is closed, the whole sheet stays with the day it was typed for. Without a change it goes along.
  const { day = openDay, said = {} }: Partial<Typed> = fields
  const night = nightWith(rows, { day, from: said.from, to: said.to })
  const isTooLong = night.minutes !== null && night.minutes > LONGEST_NIGHT
  const isHalf = night.minutes === null && (said.from !== undefined || said.to !== undefined)
  const old = sleepGoalOn(rows, day)
  const goal = fitGoal({ from: said.least ?? old.from, to: said.most ?? old.to })

  const put = (name: keyof SleepFields, value: number | null) => {
    const { [name]: _old, ...rest } = said
    const next = value === null ? rest : { ...rest, [name]: value }
    setFields(Object.keys(next).length > 0 ? { day, said: next } : {})
  }
  const clock = (label: string, name: 'from' | 'to') => (
    <StepField
      label={label}
      steps={[`${label}, earlier`, `${label}, later`]}
      value={night[name]}
      write={(minutes) => clockWords(rows, minutes)}
      read={(text) => clockFrom(rows, text, night[name] ?? USUAL[name])}
      step={(value, by) => (value === null ? USUAL[name] : stepClock(value, by))}
      onChange={(value) => put(name, value)}
      problem="That is not a time. Try 23:30"
      {...((night[name] === null || said[name] !== undefined) && { empty: 'not set' })}
    />
  )
  const hours = (label: string, name: 'least' | 'most', value: number) => (
    <StepField
      label={label}
      steps={[`${label}, less`, `${label}, more`]}
      value={value}
      write={formatLength}
      read={sleepFrom}
      step={stepLength}
      onChange={(next) => put(name, next)}
      problem="That is not a length. Try 7:30"
    />
  )

  return (
    <Sheet
      open={open}
      onClose={close}
      title="Sleep"
      actions={
        <Button kind="strong" type="submit" form={form} className="ml-auto">
          OK
        </Button>
      }
    >
      <form
        id={form}
        className="grid gap-7"
        onSubmit={(event) => {
          if (isTooLong) event.preventDefault()
          else onSubmit(event)
        }}
      >
        {day <= today && (
          <fieldset>
            <legend className="mb-3 text-xl font-medium">{day === today ? 'Last night' : `The night before ${dayWords(world, day)}`}</legend>
            <div className="sheet-pair">
              {clock('Fell asleep', 'from')}
              {clock('Got up', 'to')}
            </div>
            <p className={`mt-1 min-h-7 text-lg ${isTooLong ? 'text-warm' : 'text-soft'}`} aria-live="polite">
              {isTooLong && `That would be ${formatLength(night.minutes!)}. Please look at both times again.`}
              {isHalf && 'With both times, the night counts.'}
              {!isTooLong && night.minutes !== null && `That makes ${formatLength(night.minutes)}.`}
            </p>
          </fieldset>
        )}
        <fieldset>
          <legend className="mb-3 text-xl font-medium">Your goal</legend>
          <div className="sheet-pair">
            {hours('At least', 'least', goal.from)}
            {hours('At most', 'most', goal.to)}
          </div>
          {day !== today && <Caption className="mt-1 text-lg text-soft">It counts from {dayWords(world, day)} on.</Caption>}
        </fieldset>
      </form>
    </Sheet>
  )
}
