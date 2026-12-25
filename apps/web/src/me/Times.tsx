import {
  changeDayStart,
  changeProfile,
  clockFrom,
  clockWords,
  LATEST_DAY_START,
  stepClock,
  type Change,
  type Profile,
  type World,
} from '@lifemaxxing/core'
import { useEffect, useRef, type ReactNode } from 'react'
import { Card } from '../parts/Card.tsx'
import { StepField } from '../parts/StepField.tsx'
import { useDraft } from '../parts/useDraft.ts'
import { useAct } from '../planner/useAct.ts'

const NOON = 12 * 60
/** A hand that holds "+" or types "5:30" is one change with one Undo. So it counts after this short rest. (ms) */
const REST = 700
const nobody = () => {}

interface TimeFieldProps {
  world: World
  label: string
  value: number
  /** What the time means, below the field. */
  help: ReactNode
  /** Whether this time is possible here. */
  fits: (minutes: number) => boolean
  problem: string
  words: (time: string) => string
  make: (world: World, minutes: number) => Change[]
}

function TimeField({ world, label, value, help, fits, problem, words, make }: TimeFieldProps) {
  const { rows } = world
  const { act, tell } = useAct()
  const { fields, setFields, close } = useDraft<{ minutes: number }>({
    id: label,
    isThere: true,
    save: ({ minutes }, says) => void (says ? tell : act)(words(clockWords(rows, minutes)), (now) => make(now, minutes)),
    onClose: nobody,
  })
  const { minutes: draft } = fields
  const shown = draft ?? value

  const latest = useRef(close)
  useEffect(() => {
    latest.current = close
  })
  useEffect(() => {
    if (draft === undefined) return
    const timer = setTimeout(() => latest.current(), REST)
    return () => clearTimeout(timer)
  }, [draft])

  const read = (text: string) => {
    const minutes = clockFrom(rows, text, shown)
    return minutes !== null && fits(minutes) ? minutes : null
  }
  return (
    <div
      onBlur={() => draft !== undefined && close()}
      // The "1" of "13:00" is a time too. It must not be kept when the whole thing isn't one.
      onInput={({ target }) => read((target as HTMLInputElement).value) === null && setFields({})}
    >
      <StepField
        label={label}
        steps={[`${label}, earlier`, `${label}, later`]}
        value={shown}
        write={(minutes) => clockWords(rows, minutes)}
        read={read}
        step={(now, by) => {
          const next = stepClock(now, by)
          return fits(next) ? next : (now ?? next)
        }}
        onChange={(minutes) => minutes !== null && setFields({ minutes })}
        problem={problem}
      />
      <p className="mt-1 text-base text-soft">{help}</p>
    </div>
  )
}

export function Times({ world, profile }: { world: World; profile: Profile }) {
  const time = (minutes: number) => clockWords(world.rows, minutes)
  return (
    <Card title="Your day">
      <div className="mt-3 grid grid-cols-[repeat(auto-fit,minmax(min(100%,15rem),1fr))] gap-x-6 gap-y-5">
        <TimeField
          world={world}
          label="A new day starts at"
          value={profile.day_start}
          help="What you do before that still belongs to the day before."
          fits={(minutes) => minutes <= LATEST_DAY_START}
          problem={`A day starts between midnight and noon. Try ${time(4 * 60)}`}
          words={(at) => `A new day starts at ${at} now`}
          make={(now, day_start) => changeDayStart(now, { day_start })}
        />
        <TimeField
          world={world}
          label="Evening check-in from"
          value={profile.evening_at}
          help="From then on Today asks you to close your day."
          fits={(minutes) => minutes >= NOON}
          problem={`The evening comes after noon. Try ${time(21 * 60)}`}
          words={(at) => `Evening check-in from ${at} on`}
          make={(now, evening_at) => changeProfile(now, { evening_at })}
        />
      </div>
    </Card>
  )
}
