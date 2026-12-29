import { feelingOf, saveFeeling, type CheckIn, type Day, type Feeling, type World } from '@lifemaxxxing/core'
import { useId, useRef, type KeyboardEvent } from 'react'
import { useAct } from '../planner/useAct.ts'

type Metric = Feeling['metric']

const NAMES: Record<Metric, string> = { energy: 'Energy', mood: 'Mood' }
/** From 1 to 5. A number alone would say nothing, and a face alone could be read in two ways. */
const WORDS: Record<Metric, readonly string[]> = {
  energy: ['Empty', 'Low', 'Okay', 'Good', 'Full'],
  mood: ['Bad', 'Low', 'Okay', 'Good', 'Great'],
}
const STEP: Record<string, number> = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }

interface ScaleProps {
  metric: Metric
  value: number | null
  onChange: (value: number | null) => void
}

/** Five answers. A second click takes the answer back. */
function Scale({ metric, value, onChange }: ScaleProps) {
  const list = useRef<HTMLDivElement>(null)
  const heading = useId()
  const words = WORDS[metric]

  const onKeyDown = (event: KeyboardEvent) => {
    const step = STEP[event.key]
    if (!step) return
    event.preventDefault()
    const next = Math.min(words.length, Math.max(1, (value ?? (step > 0 ? 0 : words.length + 1)) + step))
    if (next !== value) onChange(next)
    list.current?.querySelectorAll<HTMLElement>('[role="radio"]')[next - 1]?.focus()
  }

  return (
    <div className="scale-part">
      <h4 id={heading}>{NAMES[metric]}</h4>
      <div ref={list} role="radiogroup" aria-labelledby={heading} className="scale">
        {words.map((word, i) => (
          <button
            key={word}
            type="button"
            role="radio"
            aria-checked={value === i + 1}
            tabIndex={(value ?? 1) === i + 1 ? 0 : -1}
            onClick={() => onChange(value === i + 1 ? null : i + 1)}
            onKeyDown={onKeyDown}
          >
            <i aria-hidden="true">{i + 1}</i>
            {word}
          </button>
        ))}
      </div>
    </div>
  )
}

interface FeelStepProps {
  world: World
  day: Day
  which: CheckIn
  metrics: readonly Metric[]
}

/** How the owner feels. It is saved at once, and the morning and the evening keep their own answers. */
export function FeelStep({ world, day, which, metrics }: FeelStepProps) {
  const { act } = useAct()
  return metrics.map((metric) => (
    <Scale
      key={metric}
      metric={metric}
      value={feelingOf(world.rows, { metric, which, day })}
      onChange={(value) => act(`${NAMES[metric]} saved`, (now) => saveFeeling(now, { metric, which, day, value }))}
    />
  ))
}
