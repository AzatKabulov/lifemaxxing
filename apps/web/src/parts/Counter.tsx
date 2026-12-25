import { Minus, Plus } from 'lucide-react'
import { RoundButton } from './Button.tsx'
import { CounterDigits } from './Digits.tsx'
import { useHold } from './useHold.ts'

interface CounterProps {
  /** What is counted, for screen readers: "pages". */
  label: string
  /** The number in words, where one is not like many: "1 page". */
  write?: (value: number) => string
  value: number
  /** Called for every single step, also while a button is held. */
  onStep: (change: 1 | -1) => void
  /** Called when the button is let go. */
  onRest?: () => void
  /** The small words under the number. */
  children?: string
}

/** A number with minus and plus. Hold a button and it speeds up. */
export function Counter({ label, write, value, onStep, onRest, children }: CounterProps) {
  const less = useHold(() => value > 0 && onStep(-1), onRest)
  const more = useHold(() => onStep(1), onRest)
  return (
    <div className="flex items-center justify-between gap-4">
      <RoundButton label={`Fewer ${label}`} aria-disabled={value <= 0} {...less}>
        <Minus className="size-5" />
      </RoundButton>
      <div className="grid justify-items-center gap-2" aria-live="off">
        <CounterDigits value={value} label={write ? write(value) : `${value} ${label}`} />
        {children && <span className="text-lg text-soft">{children}</span>}
      </div>
      <RoundButton label={`More ${label}`} kind="white" {...more}>
        <Plus className="size-5" />
      </RoundButton>
    </div>
  )
}
