import {
  apply,
  clockFrom,
  clockWords,
  countsOf,
  HABIT_COUNTS,
  isDay,
  PILL_COLORS,
  PILL_SHAPES,
  pillOf,
  profileOf,
  quitOn,
  stepClock,
  targetOn,
  weekdayName,
  type Day,
  type Habit,
  type MetricKey,
  type Pill,
  type Tables,
  type Weekday,
  type World,
} from '@lifemaxxing/core'
import { Caption, Field } from '../parts/Field.tsx'
import { ICON_NAMES, iconNamed } from '../parts/icons.ts'
import { Pills } from '../parts/Pills.tsx'
import { StepField } from '../parts/StepField.tsx'
import { Suggestions } from '../parts/Suggestions.tsx'
import { changesFor, findIn, type HabitTarget, type SheetFields } from './habitDraft.ts'
import { ideasOf, type HabitPlace } from './habitIdeas.ts'
import { AMOUNTS, habitIcon } from './habitWords.ts'
import { SupplementPill } from './SupplementPill.tsx'

const NAMES: Record<HabitPlace, string> = {
  habits: 'Stretch, learn Spanish, early to bed',
  supplements: 'The name on the pack',
  quit: 'Sugar-free, no late snacks',
  food: 'A small thing to tick',
  sleep: 'A small thing to tick',
  move: 'A small thing to tick',
  people: 'A small thing to tick',
  calm: 'A small thing to tick',
}

const OFTEN = [
  { key: 'every', name: 'Every day' },
  { key: 'some', name: 'Some days' },
  { key: 'times', name: 'Times a week' },
] as const
type Often = (typeof OFTEN)[number]['key']
const oftenOf = ({ weekdays, times_per_week }: Pick<Habit, 'weekdays' | 'times_per_week'>): Often =>
  times_per_week !== null ? 'times' : weekdays ? 'some' : 'every'

const TIMES = [
  { key: 'any', name: 'Any time' },
  { key: 'at', name: 'At a time' },
] as const

const WORKDAYS: readonly Weekday[] = [1, 2, 3, 4, 5]
const USUAL_TIMES = 3
const MORNING = 8 * 60
/** Seven times a week is every day. */
const MOST_TIMES = 6

const timesFrom = (text: string) => (/^\s*[1-7]\s*$/.test(text) ? Number(text) : null)

interface HabitInputsProps {
  world: World
  day: Day
  place: HabitPlace
  open: HabitTarget
  /** What was touched so far. */
  fields: SheetFields
  onChange: (fields: SheetFields) => void
}

/**
 * The fields of a habit: which ones depends on its card. A time, some days and times a week never stand there together,
 * because a habit can't have both.
 */
export function HabitInputs({ world, day, place, open, fields, onChange }: HabitInputsProps) {
  const set = (more: SheetFields) => onChange({ ...fields, ...more })
  /** The habit as it would be saved with these fields, worked out by the same rules. */
  const seen = { ...fields, name: fields.name?.trim() || ('id' in open ? undefined : '?') }
  const changes = changesFor(world, open, seen, day)
  const rows = apply(world.rows, changes)
  const saved = 'id' in open ? world.rows.habits.get(open.id) : undefined
  const shown = findIn(rows, open, changes)
  if (!shown) return null

  const often = oftenOf(shown)

  const pickOften = (next: Often) => {
    const { weekdays: _days, times_per_week: _times, at_min, ...rest } = fields
    // Going back to what it was brings back everything it had.
    if (saved && oftenOf(saved) === next) return onChange(rest)
    const time = at_min === undefined ? {} : { at_min }
    if (next === 'times') return onChange({ ...rest, times_per_week: saved?.times_per_week ?? USUAL_TIMES })
    onChange({ ...rest, ...time, times_per_week: null, weekdays: next === 'some' ? (saved?.weekdays ?? WORKDAYS) : null })
  }

  const counts = countsOf(rows, shown)
  const amount = counts && AMOUNTS[counts]
  const pickCounts = (key: MetricKey | 'tick') => {
    // A goal that was typed belongs to what was picked before.
    const { goal: _goal, counts: _counts, ...rest } = fields
    const next = key === 'tick' ? null : key
    onChange(saved && countsOf(world.rows, saved) === next ? rest : { ...rest, counts: next })
  }

  return (
    <>
      <div>
        <Field
          label="Name"
          autoComplete="off"
          // A new one begins with its name, so it can be typed at once.
          // oxlint-disable-next-line jsx-a11y/no-autofocus -- the sheet was opened for this
          autoFocus={!saved}
          maxLength={120}
          placeholder={saved?.name ?? NAMES[place]}
          value={fields.name ?? saved?.name ?? ''}
          onChange={(event) => set({ name: event.target.value })}
        />
        {!saved && (
          <div className="mt-3">
            {/* A click adds one at once. With a name typed too, closing the sheet would add a second one. */}
            <Suggestions world={world} offers={ideasOf(world, place, day)} hidden={Boolean(fields.name?.trim())} />
          </div>
        )}
      </div>

      {place === 'supplements' && <PillInputs shown={shown} dose={fields.dose ?? saved?.dose ?? ''} onChange={set} />}
      {place === 'quit' && <CleanSince rows={rows} shown={shown} day={day} onChange={(start_day) => set({ start_day })} />}

      {place !== 'quit' && (
        <div>
          <Caption aria-hidden="true">How often</Caption>
          <Pills label="How often" options={place === 'supplements' ? OFTEN.slice(0, 2) : OFTEN} value={often} onChange={pickOften} />
          {often === 'some' && (
            <Weekdays
              start={profileOf(rows)?.week_start ?? 1}
              picked={shown.weekdays ?? []}
              onChange={(weekdays) => set({ weekdays, times_per_week: null })}
            />
          )}
          {often === 'times' && (
            <StepField
              className="mt-4 w-1/2 pr-2.5"
              label="Times a week"
              steps={['Less often', 'More often']}
              value={shown.times_per_week}
              write={String}
              read={timesFrom}
              step={(times, by) => Math.min(MOST_TIMES, Math.max(1, (times ?? USUAL_TIMES) + by))}
              onChange={(times) => set({ times_per_week: times ?? USUAL_TIMES })}
              problem="That is not a number from 1 to 7"
            />
          )}
        </div>
      )}

      {place !== 'quit' && often !== 'times' && (
        <div>
          <Caption aria-hidden="true">Time</Caption>
          <Pills
            label="Time"
            options={TIMES}
            value={shown.at_min === null ? 'any' : 'at'}
            onChange={(key) => set({ at_min: key === 'any' ? null : (shown.at_min ?? saved?.at_min ?? MORNING) })}
          />
          {shown.at_min !== null && (
            <StepField
              className="mt-4 w-1/2 pr-2.5"
              label="At"
              steps={['Earlier', 'Later']}
              value={shown.at_min}
              write={(minutes) => clockWords(rows, minutes)}
              read={(text) => clockFrom(rows, text, shown.at_min)}
              step={stepClock}
              onChange={(at_min) => at_min !== null && set({ at_min })}
              problem="That is not a time. Try 7:30"
            />
          )}
        </div>
      )}

      {place === 'habits' && (
        <>
          <div>
            <Caption aria-hidden="true">Done when</Caption>
            <Pills
              label="Done when"
              options={[{ key: 'tick' as const, name: 'I tick it' }, ...HABIT_COUNTS.map((key) => ({ key, name: AMOUNTS[key]!.name }))]}
              value={counts ?? 'tick'}
              onChange={pickCounts}
            />
            {counts && amount && (
              <>
                <StepField
                  key={counts}
                  className="mt-4 w-1/2 pr-2.5"
                  label={amount.goal}
                  steps={amount.steps}
                  value={targetOn(rows, counts, day)?.value ?? null}
                  write={amount.write}
                  read={amount.read}
                  step={amount.step(rows)}
                  onChange={(goal) => goal !== null && set({ goal })}
                  problem={amount.problem}
                />
                <p className="mt-3 text-lg text-soft">
                  {amount.card ? `It is the same goal as on the ${amount.card.name} card.` : 'Focus in your day list counts for it.'}
                </p>
              </>
            )}
          </div>
          <AreaInput rows={rows} value={shown.area_id} onChange={(area_id) => set({ area_id })} />
          <IconInput value={habitIcon(rows, shown)} onChange={(icon) => set({ icon })} />
        </>
      )}
    </>
  )
}

const capital = (word: string) => word.charAt(0).toUpperCase() + word.slice(1)

/** The dose as the owner writes it, and how it looks on the card. */
function PillInputs({ shown, dose, onChange }: { shown: Habit; dose: string; onChange: (more: SheetFields) => void }) {
  const look = pillOf(shown)
  const options = <Name extends keyof Pill>(name: Name, all: readonly Pill[Name][]) =>
    all.map((key) => ({
      key,
      name: (
        <>
          <SupplementPill {...look} {...{ [name]: key }} />
          {capital(key)}
        </>
      ),
    }))
  return (
    <>
      <Field
        label="Dose"
        autoComplete="off"
        maxLength={60}
        placeholder="As it says on the pack"
        value={dose}
        onChange={(event) => onChange({ dose: event.target.value })}
      />
      <div className="look-pills">
        <Caption aria-hidden="true">Shape</Caption>
        <Pills label="Shape" options={options('shape', PILL_SHAPES)} value={look.shape} onChange={(shape) => onChange({ look: { ...look, shape } })} />
      </div>
      <div className="look-pills">
        <Caption aria-hidden="true">Color</Caption>
        <Pills label="Color" options={options('color', PILL_COLORS)} value={look.color} onChange={(color) => onChange({ look: { ...look, color } })} />
      </div>
    </>
  )
}

/** So what came before the planner counts too. */
function CleanSince({ rows, shown, day, onChange }: { rows: Tables; shown: Habit; day: Day; onChange: (start: Day) => void }) {
  const { days, best } = quitOn(rows, shown, day)
  return (
    <Field
      label="Clean since"
      type="date"
      max={day}
      // While a date is typed it isn't one for a moment. So the field keeps what stands in it.
      defaultValue={shown.start_day}
      onChange={({ target }) => {
        if (isDay(target.value) && target.value >= '1900') onChange(target.value)
      }}
      help={`${days} ${days === 1 ? 'day' : 'days'} now${best > days ? `, best run ${best}` : ''}`}
    />
  )
}

/** The seven days, from the first day of the owner's week on. One always stays. */
function Weekdays({ start, picked, onChange }: { start: Weekday; picked: readonly Weekday[]; onChange: (days: Weekday[]) => void }) {
  const days = Array.from({ length: 7 }, (_, i) => (((start - 1 + i) % 7) + 1) as Weekday)
  const toggle = (day: Weekday) => {
    const next = picked.includes(day) ? picked.filter((one) => one !== day) : [...picked, day]
    if (next.length > 0) onChange(next)
  }
  return (
    <div role="group" aria-label="Which days" className="weekday-pills">
      {days.map((day) => (
        <button key={day} type="button" className="pill" aria-pressed={picked.includes(day)} aria-label={weekdayName(day)} onClick={() => toggle(day)}>
          {weekdayName(day).slice(0, 3)}
        </button>
      ))}
    </div>
  )
}

function AreaInput({ rows, value, onChange }: { rows: Tables; value: string | null; onChange: (area: string | null) => void }) {
  const areas = [...rows.areas.values()].toSorted((a, b) => a.sort - b.sort)
  const pills = areas.map(({ id, name, icon }) => {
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
  return (
    <div>
      <Caption aria-hidden="true">Life area</Caption>
      <Pills
        label="Life area"
        options={[{ key: 'none', name: 'None' }, ...pills]}
        value={value ?? 'none'}
        onChange={(key) => onChange(key === 'none' ? null : key)}
      />
    </div>
  )
}

/** "Glass water" for the icon "glass-water", so it can be heard too. */
const iconWords = (icon: string) => capital(icon.replace(/-\d+$/, '').replaceAll('-', ' '))

const ICONS = ICON_NAMES.map((key) => {
  const Icon = iconNamed(key)
  return {
    key,
    name: (
      <>
        <Icon className="size-5" />
        <span className="sr-only">{iconWords(key)}</span>
      </>
    ),
  }
})

function IconInput({ value, onChange }: { value: string; onChange: (icon: string) => void }) {
  return (
    <div className="icon-pills">
      <Caption aria-hidden="true">Icon</Caption>
      <Pills label="Icon" options={ICONS} value={value} onChange={onChange} />
    </div>
  )
}
