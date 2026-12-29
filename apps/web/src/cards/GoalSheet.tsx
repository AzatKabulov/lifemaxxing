import { dayWords, numberFrom, setGoal, targetOn, todayOf, type Day, type MetricKey, type World } from '@lifemaxxxing/core'
import { useId } from 'react'
import { Button } from '../parts/Button.tsx'
import { Sheet } from '../parts/Layer.tsx'
import { StepField } from '../parts/StepField.tsx'
import { useDraft } from '../parts/useDraft.ts'
import { useAct } from '../planner/useAct.ts'

export interface GoalField {
  metric: MetricKey
  label: string
  /** One press on plus or minus. */
  step: number
  most: number
  /** "8000 steps" */
  write: (value: number) => string
  /** Null when it can't be read. */
  read?: (text: string) => number | null
}

interface GoalSheetProps {
  world: World
  day: Day
  open: boolean
  onClose: () => void
  title: string
  goals: readonly GoalField[]
}

type Goals = Partial<Record<MetricKey, number>>

/** The day belongs to what is typed: another one can open under the sheet, with "Back" or when a new day begins. */
interface Typed {
  day: Day
  next: Goals
}

/** The next round number, up or down. */
const further = (value: number, by: 1 | -1, step: number) => (by === 1 ? Math.floor(value / step) + 1 : Math.ceil(value / step) - 1) * step

/** Only goals. They count from the open day on, and the days before keep theirs. */
export function GoalSheet({ world, day: openDay, open, onClose, title, goals }: GoalSheetProps) {
  const { tell } = useAct()
  const form = useId()
  const { fields, setFields, close, onSubmit } = useDraft<Typed>({
    id: open ? 'goals' : null,
    isThere: open,
    onClose,
    save({ day: typedFor, next }) {
      const touched = goals.filter(({ metric }) => next[metric] !== undefined)
      const [first] = touched
      const words = first && touched.length === 1 ? `Your goal is ${first.write(next[first.metric]!)} now` : 'Your goals changed'
      tell(words, (now) => touched.flatMap(({ metric }) => setGoal(now, { metric, value: next[metric]!, day: typedFor })))
    },
  })

  // Until it is closed, the whole sheet stays with the day it was typed for. Without a change it goes along.
  const { day = openDay, next: changed = {} }: Partial<Typed> = fields
  return (
    <Sheet
      open={open}
      onClose={close}
      title={title}
      actions={
        <Button kind="strong" type="submit" form={form} className="ml-auto">
          OK
        </Button>
      }
    >
      <form id={form} className="grid gap-5" onSubmit={onSubmit}>
        {goals.map(({ metric, label, step, most, write, read = numberFrom }) => {
          const saved = targetOn(world.rows, metric, day)?.value ?? null
          return (
            <StepField
              key={metric}
              label={label}
              steps={[`${label}, less`, `${label}, more`]}
              value={changed[metric] ?? saved}
              write={write}
              read={(text) => {
                const value = read(text)
                return value !== null && value > 0 && value <= most ? value : null
              }}
              step={(value, by) => Math.min(most, Math.max(step, further(value ?? 0, by, step)))}
              onChange={(value) => {
                const { [metric]: _old, ...rest } = changed
                const next = value === null ? rest : { ...rest, [metric]: value }
                setFields(Object.keys(next).length > 0 ? { day, next } : {})
              }}
              problem={`That is not clear. Try ${write(step * 4)}`}
              {...(saved === null && { empty: 'no goal' })}
            />
          )
        })}
      </form>
      {day !== todayOf(world) && <p className="mt-5 text-lg text-soft">It counts from {dayWords(world, day)} on.</p>}
    </Sheet>
  )
}
