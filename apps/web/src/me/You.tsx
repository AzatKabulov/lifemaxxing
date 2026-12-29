import { changeName, changeProfile, clockWords, LONGEST_NAME, type Profile, type Tables, type World } from '@lifemaxxxing/core'
import type { KeyboardEvent } from 'react'
import { Card } from '../parts/Card.tsx'
import { Caption, Field } from '../parts/Field.tsx'
import { Pills } from '../parts/Pills.tsx'
import { Switch } from '../parts/Switch.tsx'
import { useDraft } from '../parts/useDraft.ts'
import { useAct } from '../planner/useAct.ts'

const nobody = () => {}

/** It is kept when the owner leaves the field, also by leaving the page or closing the laptop. */
function NameField({ name }: { name: string }) {
  const { act, tell } = useAct()
  const { fields, setFields, close } = useDraft<{ name: string }>({
    id: 'name',
    isThere: true,
    save: (next, says) => void (says ? tell : act)('Name changed', (now) => changeName(now, next)),
    onClose: nobody,
  })
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Enter' && !event.nativeEvent.isComposing) close()
  }
  return (
    <Field
      label="Name"
      autoComplete="given-name"
      maxLength={LONGEST_NAME}
      help="Your morning check-in greets you with it."
      value={fields.name ?? name}
      onChange={(event) => setFields({ name: event.target.value })}
      onBlur={close}
      onKeyDown={onKeyDown}
    />
  )
}

/** The days on which a week can start. */
const STARTS = [
  { key: '1', day: 1, name: 'Monday' },
  { key: '6', day: 6, name: 'Saturday' },
  { key: '7', day: 7, name: 'Sunday' },
] as const

const SIX = 18 * 60
/** How a time looks in this planner: "18:00" or "6:00 pm". */
const example = ({ rows }: { rows: Tables }) => clockWords(rows, SIX)

export function You({ world, profile }: { world: World; profile: Profile }) {
  const { tell } = useAct()
  return (
    <Card title="You">
      <div className="mt-3 grid gap-5">
        <NameField name={profile.name} />
        <div>
          <Caption aria-hidden="true">Your week starts on</Caption>
          <Pills
            label="Your week starts on"
            options={STARTS}
            value={String(profile.week_start) as (typeof STARTS)[number]['key']}
            onChange={(key) => {
              const { day, name } = STARTS.find((one) => one.key === key)!
              tell(`Your week starts on ${name} now`, (now) => changeProfile(now, { week_start: day }))
            }}
          />
        </div>
        <Switch
          label="24-hour clock"
          help={`Six in the evening is ${example(world)}`}
          on={profile.clock_24h}
          onChange={(clock_24h) =>
            tell((_before, after) => `Six in the evening is ${example(after)} now`, (now) => changeProfile(now, { clock_24h }))
          }
        />
      </div>
    </Card>
  )
}
