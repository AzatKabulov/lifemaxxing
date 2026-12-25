import {
  apply,
  changeItem,
  clockFrom,
  clockWords,
  countWords,
  findMetric,
  lengthFrom,
  lengthWords,
  otherTiming,
  profileOf,
  stepClock,
  stepLength,
  targetOn,
  todayOf,
  usualOf,
  type Item,
  type ItemFields,
  type Timing,
  type World,
} from '@lifemaxxing/core'
import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { Button } from '../parts/Button.tsx'
import { Caption, Field, LongField } from '../parts/Field.tsx'
import { iconNamed } from '../parts/icons.ts'
import { Sheet } from '../parts/Layer.tsx'
import { Pills } from '../parts/Pills.tsx'
import { StepField } from '../parts/StepField.tsx'
import { useAct } from '../planner/useAct.ts'
import { useLineActs } from './useLineActs.ts'
import { WeekStrip } from './WeekStrip.tsx'

interface LineSheetProps {
  world: World
  /** The line that is open, or null. */
  id: string | null
  onClose: () => void
}

/**
 * Everything about one line. There is no save button to forget: closing it in any way keeps what was changed,
 * as one step that can be taken back.
 */
export function LineSheet({ world, id, onClose }: LineSheetProps) {
  const { act } = useAct()
  const { change, remove } = useLineActs()
  const form = useId()
  const item = id === null ? undefined : world.rows.items.get(id)
  const isThere = item !== undefined && !item.deleted_at

  // Only what the owner touched, so everything else can change in the meantime.
  const [draft, setDraft] = useState<{ id: string | null; fields: ItemFields }>({ id: null, fields: {} })
  const fields = draft.id === id ? draft.fields : {}
  const forget = () => setDraft({ id: null, fields: {} })

  const save = (says: boolean) => {
    if (!isThere || Object.keys(fields).length === 0) return
    const make = (now: World) => changeItem(now, { id: item.id, ...fields })
    if (says) change(item, make)
    else act(`${item.title} changed`, make)
  }
  const close = () => {
    save(true)
    forget()
    onClose()
  }

  // Leaving the page or closing the laptop keeps it too.
  const latest = useRef(save)
  useEffect(() => {
    latest.current = save
  })
  useEffect(() => {
    const onHide = () => {
      if (document.hidden) latest.current(false)
    }
    document.addEventListener('visibilitychange', onHide)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      latest.current(true)
    }
  }, [])

  // Another tab can take the line away. Then it doesn't come back by itself when that is undone.
  const isGone = id !== null && !isThere
  useEffect(() => {
    if (isGone) onClose()
  }, [isGone, onClose])

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const unclear = event.currentTarget.querySelector<HTMLElement>('[aria-invalid="true"]')
    if (unclear) unclear.focus()
    else close()
  }

  return (
    <Sheet
      open={isThere}
      onClose={close}
      title={item?.title ?? ''}
      actions={
        <>
          <Button
            onClick={() => {
              if (item) remove(item)
              forget()
              onClose()
            }}
          >
            Remove
          </Button>
          <Button kind="strong" type="submit" form={form} className="ml-auto">
            OK
          </Button>
        </>
      }
    >
      {item && (
        <form key={item.id} id={form} className="grid gap-5" onSubmit={onSubmit}>
          <LineFields
            world={world}
            item={item}
            fields={fields}
            onChange={(next) => setDraft({ id: item.id, fields: next })}
          />
        </form>
      )}
    </Sheet>
  )
}

const TIMINGS = [
  { key: 'fixed', name: 'Fixed' },
  { key: 'flexible', name: 'Flexible' },
  { key: 'anytime', name: 'Anytime' },
] as const
/** Without a day it waits with the quick tasks. */
const NO_DAY = { key: 'none', name: 'No day' } as const

const COUNTS = [
  { key: 'nothing', name: 'Nothing' },
  { key: 'workout_min', name: 'Workout' },
  { key: 'focus_min', name: 'Focus' },
  { key: 'calm_min', name: 'Calm' },
  { key: 'pages', name: 'Pages' },
] as const

const USUAL_PAGES = 20
const readPages = (text: string) => (/^\s*0*[1-9]\d{0,3}\s*$/.test(text) ? Number(text) : null)

interface LineFieldsProps {
  world: World
  item: Item
  /** What was changed so far. */
  fields: ItemFields
  onChange: (fields: ItemFields) => void
}

function LineFields({ world, item, fields, onChange }: LineFieldsProps) {
  const { rows } = world
  const set = (more: ItemFields) => onChange({ ...fields, ...more })
  /** The line as it would be saved with these changes, worked out by the same rules. */
  const lineWith = (changes: ItemFields) => apply(rows, changeItem(world, { id: item.id, ...changes })).items.get(item.id) ?? item
  const shown = lineWith(fields)
  const day = shown.day ?? todayOf(world)

  const pickWhen = (when: Timing | 'none') => {
    const { timing: _timing, start_min: _start, window_from: _from, window_to: _to, day: _day, ...others } = fields
    if (when === 'none') return onChange(item.day ? { ...others, day: null } : others)
    // A time needs a day: the one it had, or today.
    const planned = fields.day ?? item.day ?? day
    const rest = planned === item.day ? others : { ...others, day: planned }
    // Going back to what it was brings back its old times too.
    onChange(when === item.timing ? rest : { ...rest, ...otherTiming(world, shown.day ? shown : lineWith(rest), when) })
  }

  const clock = (label: string, name: 'start_min' | 'window_from' | 'window_to') => {
    const value = fields[name] ?? shown[name]
    return (
      <StepField
        key={name}
        label={label}
        steps={[`${label}, earlier`, `${label}, later`]}
        value={value}
        write={(minutes) => clockWords(rows, minutes)}
        read={(text) => clockFrom(rows, text, value)}
        step={stepClock}
        onChange={(next) => set({ [name]: next })}
        problem="That is not a time. Try 7:30"
      />
    )
  }

  const areas = [...rows.areas.values()].toSorted((a, b) => a.sort - b.sort)
  const areaPills = areas.map(({ id, name, icon }) => {
    const Icon = iconNamed(icon)
    return {
      key: id,
      name: (
        <>
          <Icon className="size-[1.1em]" />
          {name}
        </>
      ),
    }
  })

  const counted = rows.metrics.get(shown.metric_id ?? '')?.key ?? 'nothing'
  const pickCount = (key: (typeof COUNTS)[number]['key']) => {
    if (key === 'nothing') return set({ metric_id: null, amount: null })
    const pages = item.amount ?? usualOf(rows, shown.title).amount ?? targetOn(rows, 'pages', day)?.value ?? USUAL_PAGES
    return set({ metric_id: findMetric(rows, key)?.id ?? null, amount: key === 'pages' ? pages : null })
  }
  const counts = countWords(rows, shown)

  return (
    <>
      <Field
        label="What"
        autoComplete="off"
        maxLength={300}
        placeholder={item.title}
        value={fields.title ?? item.title}
        onChange={(event) => set({ title: event.target.value })}
      />
      <div>
        <Caption aria-hidden="true">When</Caption>
        <Pills
          label="When"
          options={item.status === 'done' ? TIMINGS : [...TIMINGS, NO_DAY]}
          value={shown.day ? (fields.timing ?? item.timing) : 'none'}
          onChange={pickWhen}
        />
        {/* Side by side where there is room, on a phone below each other. */}
        <div className="mt-4 grid grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] gap-x-5 gap-y-3">
          {shown.timing === 'fixed' && clock('Time', 'start_min')}
          {shown.timing === 'flexible' && [clock('From', 'window_from'), clock('To', 'window_to')]}
          <StepField
            key="length"
            label="Length"
            steps={['Shorter', 'Longer']}
            value={shown.length_min}
            write={lengthWords}
            read={lengthFrom}
            step={stepLength}
            onChange={(length_min) => set({ length_min })}
            problem="That is not a length. Try 45 or 1h30"
            empty="not set"
          />
          {shown.timing === 'flexible' && shown.start_min !== null && (
            <p className="self-center pt-6 text-lg text-soft">Planned at {clockWords(rows, shown.start_min)}</p>
          )}
        </div>
      </div>
      <div>
        <Caption aria-hidden="true">Day</Caption>
        <WeekStrip label="Day" day={shown.day} today={todayOf(world)} weekStart={profileOf(rows)?.week_start} onPick={(next) => set({ day: next })} />
      </div>
      <div>
        <Caption aria-hidden="true">Life area</Caption>
        <Pills
          label="Life area"
          options={[{ key: 'none', name: 'None' }, ...areaPills]}
          value={shown.area_id ?? 'none'}
          onChange={(key) => set({ area_id: key === 'none' ? null : key })}
        />
      </div>
      <div>
        <Caption aria-hidden="true">Counts as</Caption>
        <Pills label="Counts as" options={COUNTS} value={counted as (typeof COUNTS)[number]['key']} onChange={pickCount} />
        {counted === 'pages' && (
          <StepField
            className="mt-4 w-1/2 pr-2.5"
            label="How many pages"
            steps={['Fewer pages', 'More pages']}
            value={shown.amount}
            write={String}
            read={readPages}
            step={(pages, by) => Math.max(1, (pages ?? 0) + by)}
            onChange={(amount) => set({ amount })}
            problem="That is not a number. Try 20"
          />
        )}
        {counted !== 'nothing' && (
          <p className="mt-3 text-lg text-soft">{counts ? `Ticking it counts ${counts}.` : 'Give it a length, then ticking it counts.'}</p>
        )}
      </div>
      <LongField label="Note" value={fields.note ?? item.note} onChange={(event) => set({ note: event.target.value })} />
    </>
  )
}
