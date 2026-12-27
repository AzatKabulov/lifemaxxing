import {
  apply,
  changeFromHere,
  changeItem,
  clockFrom,
  clockWords,
  countWords,
  findMetric,
  habitsForLines,
  itemOf,
  occurrenceOf,
  lengthFrom,
  lengthWords,
  otherTiming,
  profileOf,
  readRepeat,
  repeatOf,
  ruleWords,
  stepClock,
  stepLength,
  targetOn,
  todayOf,
  usualOf,
  weekdayOf,
  type Day,
  type Item,
  type ItemFields,
  type Repeat,
  type RepeatingFields,
  type Timing,
  type World,
} from '@lifemaxxing/core'
import { useId } from 'react'
import { FocusButton } from '../focus/FocusButton.tsx'
import { Button } from '../parts/Button.tsx'
import { Caption, Field, LongField } from '../parts/Field.tsx'
import { iconNamed } from '../parts/icons.ts'
import { Sheet } from '../parts/Layer.tsx'
import { Pills } from '../parts/Pills.tsx'
import { StepField } from '../parts/StepField.tsx'
import { useDraft } from '../parts/useDraft.ts'
import { useAct } from '../planner/useAct.ts'
import { SmallSteps } from '../tasks/SmallSteps.tsx'
import { DueField, ProjectPills } from '../tasks/TaskFields.tsx'
import { RepeatFields } from './RepeatFields.tsx'
import { useLineActs } from './useLineActs.ts'
import { WeekStrip } from './WeekStrip.tsx'

/** What was changed. Of something that repeats it is about one day, unless `scope` says it is about all from here on. */
type Draft = RepeatingFields & { scope?: Scope }
type Scope = 'day' | 'on'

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
  const { change, remove, changeOn, removeOn } = useLineActs()
  const form = useId()
  const item = id === null ? undefined : itemOf(world.rows, id)
  const isThere = item !== undefined

  const { fields, setFields, close, drop, onSubmit } = useDraft<Draft>({
    id,
    isThere,
    onClose,
    save({ scope, ...next }, says) {
      if (!item || Object.keys(next).length === 0) return
      if (scope === 'on' || next.repeat) {
        if (says) changeOn(item, next)
        else act(`${item.title} changed`, (now) => changeFromHere(now, { id: item.id, ...next }))
        return
      }
      const make = (now: World) => changeItem(now, { id: item.id, ...next })
      if (says) change(item, make)
      else act(`${item.title} changed`, make)
    },
  })

  const one = item && occurrenceOf(world.rows, item.id)
  const isOn = fields.scope === 'on'
  const here = one && one.day < todayOf(world) ? 'From today on' : 'From here on'

  return (
    <Sheet
      open={isThere}
      onClose={close}
      title={item?.title ?? ''}
      actions={
        <>
          <Button
            onClick={() => {
              if (item) (isOn ? removeOn : remove)(item)
              drop()
            }}
          >
            {one ? (isOn ? `Remove ${here.toLowerCase()}` : 'Remove this day') : 'Remove'}
          </Button>
          <Button kind="strong" type="submit" form={form} className="ml-auto">
            OK
          </Button>
        </>
      }
    >
      {item && (
        <form key={item.id} id={form} className="grid gap-5" onSubmit={onSubmit}>
          {one && (
            <div>
              <Caption aria-hidden="true">Change</Caption>
              <Pills
                label="Change"
                options={[
                  { key: 'day', name: 'Only this day' },
                  { key: 'on', name: here },
                ]}
                value={fields.scope ?? 'day'}
                onChange={(scope) => {
                  // A day only moves alone, and the rule only counts for all of them.
                  const { day: _day, repeat: _repeat, ...rest } = fields
                  setFields({ ...rest, scope })
                }}
              />
              {!isOn && <p className="mt-3 text-lg text-soft">{`It comes ${ruleWords(world, one.series)}.`}</p>}
            </div>
          )}
          <LineFields
            world={world}
            item={item}
            fields={fields}
            onChange={setFields}
            onStart={close}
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

/** "Every Friday" goes along when its first day moves to a Monday. Several weekdays stay as they were picked. */
function movedTo(repeat: Repeat, from: Day, to: Day): Repeat {
  const { weekdays, date, ...rest } = repeat
  const isLike = repeat.every === 'week' ? weekdays!.length === 1 && weekdays![0] === weekdayOf(from) : date === Number(from.slice(8))
  return isLike ? readRepeat(rest, to)! : repeat
}

interface LineFieldsProps {
  world: World
  item: Item
  /** What was changed so far. */
  fields: Draft
  onChange: (fields: Draft) => void
  /** Keeps what was changed and closes the sheet, right before a focus round starts. */
  onStart: () => void
}

function LineFields({ world, item, fields, onChange, onStart }: LineFieldsProps) {
  const { rows } = world
  const set = (more: Draft) => onChange({ ...fields, ...more })
  const { scope, repeat, ...own } = fields
  const series = occurrenceOf(rows, item.id)?.series
  const isOn = scope === 'on'
  /** The line as it would be saved with these changes, worked out by the same rules. */
  const lineWith = (changes: ItemFields) => itemOf(apply(rows, changeItem(world, { id: item.id, ...changes })), item.id) ?? item
  const shown = lineWith(own)
  const day = shown.day ?? todayOf(world)

  const pickWhen = (when: Timing | 'none') => {
    const { timing: _timing, start_min: _start, window_from: _from, window_to: _to, ...rest } = fields
    if (when === 'none') return onChange({ ...rest, day: null })
    // A time needs a day: the one it had, or today.
    const next = shown.day ? rest : { ...rest, day: item.day ?? day }
    // Going back to what it was brings back its old times too.
    onChange(when === item.timing ? next : { ...next, ...otherTiming(world, shown.day ? shown : lineWith(next), when) })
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
  const habits = habitsForLines(rows, day)
  const habit = habits.find(({ id }) => id === shown.habit_id)

  const pickRepeat = (next: Repeat | null) => {
    const { repeat: _repeat, ...rest } = fields
    // For something that never repeated, "never" is no change.
    onChange(next || series ? { ...rest, repeat: next } : rest)
  }
  const pickDay = (next: Day) => set({ day: next, ...(repeat && { repeat: movedTo(repeat, day, next) }) })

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
      {!isOn && <FocusButton item={item} onStart={onStart} />}
      {!isOn && <SmallSteps world={world} task={item} />}
      <div>
        <Caption aria-hidden="true">When</Caption>
        <Pills
          label="When"
          options={item.status === 'done' || isOn || repeat ? TIMINGS : [...TIMINGS, NO_DAY]}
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
      {!isOn && (
        <div>
          <Caption aria-hidden="true">Day</Caption>
          <WeekStrip label="Day" day={shown.day} today={todayOf(world)} weekStart={profileOf(rows)?.week_start} onPick={pickDay} />
        </div>
      )}
      {!item.parent_id && (isOn || !series) && (
        <RepeatFields
          world={world}
          day={isOn && day < todayOf(world) ? todayOf(world) : day}
          repeat={repeat === undefined ? (series ? repeatOf(series) : null) : repeat}
          onChange={pickRepeat}
        />
      )}
      {!series && <DueField shown={shown} onChange={set} />}
      <ProjectPills world={world} shown={shown} onChange={set} />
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
      {habits.length > 0 && (
        <div>
          <Caption aria-hidden="true">Habit</Caption>
          <Pills
            label="Habit"
            options={[{ key: 'none', name: 'None' }, ...habits.map(({ id, name }) => ({ key: id, name }))]}
            value={habit?.id ?? 'none'}
            onChange={(key) => set({ habit_id: key === 'none' ? null : key })}
          />
          {habit && <p className="mt-3 text-lg text-soft">Ticking one of them ticks the other too.</p>}
        </div>
      )}
      <LongField label="Note" value={fields.note ?? item.note} onChange={(event) => set({ note: event.target.value })} />
    </>
  )
}
