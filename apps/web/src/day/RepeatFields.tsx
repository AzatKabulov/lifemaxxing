import {
  addDays,
  daysBetween,
  dayWords,
  profileOf,
  readRepeat,
  readUntil,
  repeatWords,
  type Day,
  type Repeat,
  type World,
} from '@lifemaxxxing/core'
import { Caption } from '../parts/Field.tsx'
import { Pills } from '../parts/Pills.tsx'
import { StepField } from '../parts/StepField.tsx'
import { Weekdays } from '../parts/Weekdays.tsx'

const HOW = [
  { key: 'never', name: 'Never' },
  { key: 'day', name: 'Daily' },
  { key: 'week', name: 'Weekly' },
  { key: 'month', name: 'Monthly' },
  { key: 'year', name: 'Yearly' },
] as const

const MOST_STEPS = 999
/** "2", "2 weeks", "week". */
const readStep = (text: string) => {
  const step = Number(/\d+/.exec(text)?.[0] ?? (/[a-z]/i.test(text) ? 1 : 0))
  return step >= 1 && step <= MOST_STEPS ? step : null
}

const WEEK = 7
const WEEKS_AT_FIRST = 4

interface RepeatFieldsProps {
  world: World
  /** The day it begins on, or from which on it changes. */
  day: Day
  repeat: Repeat | null
  onChange: (repeat: Repeat | null) => void
}

/** How often something repeats, on which days and until when. */
export function RepeatFields({ world, day, repeat, onChange }: RepeatFieldsProps) {
  const set = (more: Partial<Repeat>) => repeat && onChange({ ...repeat, ...more })
  const pick = (every: (typeof HOW)[number]['key']) => onChange(every === 'never' ? null : readRepeat({ every, until: repeat?.until }, day))
  return (
    <div>
      <Caption aria-hidden="true">Repeats</Caption>
      <Pills label="Repeats" options={HOW} value={repeat?.every ?? 'never'} onChange={pick} />
      {repeat && (
        <>
          {repeat.every === 'week' && (
            <Weekdays start={profileOf(world.rows)?.week_start ?? 1} picked={repeat.weekdays!} onChange={(weekdays) => set({ weekdays: weekdays.toSorted((a, b) => a - b) })} />
          )}
          <div className="mt-4 grid grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] gap-x-5 gap-y-3">
            <StepField
              label="Every"
              steps={['More often', 'Less often']}
              value={repeat.step}
              write={(step) => (step === 1 ? repeat.every : `${step} ${repeat.every}s`)}
              read={readStep}
              step={(step, by) => Math.min(MOST_STEPS, Math.max(1, (step ?? 1) + by))}
              onChange={(step) => set({ step: step ?? 1 })}
              problem="That is not a number. Try 2"
            />
            <StepField
              label="Until"
              steps={['A week earlier', 'A week later']}
              // As days from the first one, because the field counts with numbers.
              value={repeat.until === null ? null : daysBetween(day, repeat.until)}
              write={(days) => dayWords(world, addDays(day, days))}
              read={(text) => {
                const until = readUntil(text, day)
                return until === null ? null : daysBetween(day, until)
              }}
              step={(days, by) => (days === null ? WEEKS_AT_FIRST * WEEK : Math.max(0, days + by * WEEK))}
              onChange={(days) => set({ until: days === null ? null : addDays(day, days) })}
              problem="That is not a day after this one. Try June or 5 June"
              empty="no end"
            />
          </div>
          <p className="mt-3 text-lg text-soft">{`It comes ${repeatWords(repeat, day)}.`}</p>
        </>
      )}
    </div>
  )
}
