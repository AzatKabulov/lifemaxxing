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
} from '@lifemaxxxing/core'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Card } from '../parts/Card.tsx'
import { StepField } from '../parts/StepField.tsx'
import { useDraft } from '../parts/useDraft.ts'
import { useAct } from '../planner/useAct.ts'

const NOON = 12 * 60
/** A hand that holds "+" makes one change with one Undo. So steps count after this short rest. (ms) */
const REST = 700
/** The time has its minutes, or says which half of the day. A "1" can still be on the way to "10:00". */
const isWhole = (text: string) => /\d[:.]\d\d|\d{4}|[a-z]/i.test(text)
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
  /** What is being typed, or null when the last change was a step. */
  const [typed, setTyped] = useState<string | null>(null)
  const { fields, setFields, close } = useDraft<{ minutes: number }>({
    id: label,
    isThere: true,
    save: ({ minutes }, says) => {
      // The page is hidden in the middle of typing. The beginning of a time would move planned lines without a word,
      // and that is worse than a time that has to be typed again.
      if (!says && typed !== null && !isWhole(typed)) return
      const change = says ? tell : act
      change(words(clockWords(rows, minutes)), (now) => make(now, minutes))
    },
    onClose: nobody,
  })
  const { minutes: draft } = fields
  const shown = draft ?? value

  const latest = useRef(close)
  useEffect(() => {
    latest.current = close
  })
  // Typing can pause for as long as it likes. It counts with Enter, or when the field is left.
  useEffect(() => {
    if (draft === undefined || typed !== null) return
    const timer = setTimeout(() => latest.current(), REST)
    return () => clearTimeout(timer)
  }, [draft, typed])

  const read = (text: string) => {
    const minutes = clockFrom(rows, text, shown)
    return minutes !== null && fits(minutes) ? minutes : null
  }
  return (
    // oxlint-disable-next-line jsx-a11y/no-static-element-interactions -- it only hears what the field inside it hears
    <div
      onBlur={({ target, currentTarget, relatedTarget }) => {
        // From the field to "+" is still the same visit, and when only the window loses the keys, the focus stays too.
        const stays = currentTarget.contains(relatedTarget) || target === document.activeElement
        if (draft !== undefined && !stays) close()
      }}
      onKeyDown={({ key, target }) => {
        if (key === 'Enter' && target instanceof HTMLInputElement && draft !== undefined) close()
      }}
      onInput={({ target }) => {
        const { value: text } = target as HTMLInputElement
        setTyped(text)
        // The "1" of "13:00" is a time too. It must not be kept when the whole thing isn't one.
        if (read(text) === null) setFields({})
      }}
    >
      <StepField
        label={label}
        steps={[`${label}, earlier`, `${label}, later`]}
        value={shown}
        write={(minutes) => clockWords(rows, minutes)}
        read={read}
        step={(now, by) => {
          setTyped(null)
          const next = stepClock(now, by)
          return fits(next) ? next : (now ?? next)
        }}
        onChange={(minutes) => minutes !== null && setFields({ minutes })}
        problem={problem}
      />
      <p className="mt-1.5 text-base text-soft">{help}</p>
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
