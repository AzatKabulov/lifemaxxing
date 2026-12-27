import { addPreset, changePreset, lengthFrom, lengthWords, MOST_FOCUS, presetWords, removePreset, rowId, type PresetFields, type World } from '@lifemaxxing/core'
import { useId, useRef, type FormEvent } from 'react'
import { Button } from '../parts/Button.tsx'
import { Field } from '../parts/Field.tsx'
import { Sheet } from '../parts/Layer.tsx'
import { StepField } from '../parts/StepField.tsx'
import { useDraft } from '../parts/useDraft.ts'
import { useAct } from '../planner/useAct.ts'

/** Opens the sheet for times that aren't there yet. */
export const NEW_PRESET = 'new'
const START = { name: '', work_min: 45, break_min: 15 }

/** Up to ten minutes one by one, then in fives. */
const stepMinutes = (least: number, most: number) => (value: number | null, by: 1 | -1) => {
  const now = value ?? least
  const size = (by === 1 ? now < 10 : now <= 10) ? 1 : 5
  const next = (by === 1 ? Math.floor(now / size) + 1 : Math.ceil(now / size) - 1) * size
  return Math.min(most, Math.max(least, next))
}
/** A length, or nothing when it is too long. 0 is fine for the break. */
const readMinutes = (least: number, most: number) => (text: string) => {
  const minutes = /^\s*0+\s*$/.test(text) ? 0 : lengthFrom(text)
  return minutes !== null && minutes >= least && minutes <= most ? minutes : null
}

const FIELDS = [
  { name: 'work_min', label: 'Focus', least: 1, most: MOST_FOCUS.work_min, problem: 'That is not a length. Try 45 or 1h30' },
  { name: 'break_min', label: 'Break', least: 0, most: MOST_FOCUS.break_min, problem: 'That is not a length. Try 10, or 0 for none' },
] as const

interface PresetSheetProps {
  world: World
  /** The one that is open, `NEW_PRESET` for a new one, or null. */
  id: string | null
  onAdd: (id: string) => void
  onClose: () => void
}

/** Times to pick, the owner's own ones and the first four: a name, how long to focus and how long to rest. */
export function PresetSheet({ world, id, onAdd, onClose }: PresetSheetProps) {
  const { act, tell } = useAct()
  const form = useId()
  const isNew = id === NEW_PRESET
  const preset = id === null ? undefined : world.rows.focus_presets.get(id)
  const isThere = isNew || (preset !== undefined && !preset.deleted_at)
  /** A new one that was kept already, because the page was hidden while its sheet was open. */
  const made = useRef<string | null>(null)

  const save = (next: PresetFields, says: boolean) => {
    const known = isNew ? made.current : id
    const words = (_: World, after: World) => {
      const now = after.rows.focus_presets.get(known ?? '')
      return now ? `${presetWords(now)} changed` : `${presetWords({ ...START, ...next })} added`
    }
    const step = (says ? tell : act)(words, (now) => (known ? changePreset(now, { id: known, ...next }) : addPreset(now, { ...START, ...next })))
    if (!isNew || !step || made.current) return
    made.current = rowId(step.changes[0]!)
    onAdd(made.current)
  }
  const { fields, setFields, close, drop, onSubmit } = useDraft<PresetFields>({
    id,
    isThere,
    save,
    onClose: () => {
      made.current = null
      onClose()
    },
  })
  const submit = (event: FormEvent<HTMLFormElement>) => {
    const isTouched = Object.keys(fields).length > 0 || event.currentTarget.querySelector('[aria-invalid="true"]')
    if (!isNew || isTouched || made.current) return onSubmit(event)
    // The times that stand there are what the owner wants.
    event.preventDefault()
    save({}, true)
    drop()
  }

  const shown = { ...START, ...preset, ...fields }
  return (
    <Sheet
      open={isThere && id !== null}
      onClose={close}
      title={isNew ? 'Your own times' : preset ? presetWords(preset) : ''}
      actions={
        <>
          {preset && (
            <Button
              onClick={() => {
                tell(`${presetWords(preset)} removed`, (now) => removePreset(now, { id: preset.id }))
                drop()
              }}
            >
              Remove
            </Button>
          )}
          <Button kind="strong" type="submit" form={form} className="ml-auto">
            {isNew ? 'Add' : 'OK'}
          </Button>
        </>
      }
    >
      <form key={id} id={form} className="grid gap-5" onSubmit={submit}>
        <Field
          label="Name"
          autoComplete="off"
          maxLength={MOST_FOCUS.name}
          placeholder="Can stay empty"
          value={shown.name}
          onChange={(event) => setFields({ ...fields, name: event.target.value })}
        />
        <div className="grid grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] gap-x-5 gap-y-3">
          {FIELDS.map(({ name, label, least, most, problem }) => (
            <StepField
              key={name}
              label={label}
              steps={[`${label}, shorter`, `${label}, longer`]}
              value={shown[name]}
              write={(minutes) => (minutes === 0 ? 'none' : lengthWords(minutes))}
              read={readMinutes(least, most)}
              step={stepMinutes(least, most)}
              onChange={(minutes) => {
                if (minutes !== null) setFields({ ...fields, [name]: minutes })
              }}
              problem={problem}
            />
          ))}
        </div>
      </form>
    </Sheet>
  )
}
