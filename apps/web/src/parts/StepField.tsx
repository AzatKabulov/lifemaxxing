import { Minus, Plus } from 'lucide-react'
import { useId, useRef, useState, type FocusEvent, type KeyboardEvent } from 'react'
import { RoundButton } from './Button.tsx'
import { useHold } from './useHold.ts'

interface StepFieldProps {
  label: string
  /** What the buttons do, for screen readers: "Earlier" and "Later". */
  steps: readonly [less: string, more: string]
  value: number | null
  /** How a value is written in the field. */
  write: (value: number) => string
  /** Null when it isn't clear what was typed. */
  read: (text: string) => number | null
  /** The value one step further. */
  step: (value: number | null, by: 1 | -1) => number
  /** `isHeld` while a number is being typed, "8" on the way to "8000", or a button is held: `onRest` comes after it. */
  onChange: (value: number | null, isHeld: boolean) => void
  /** Called when a button is let go, after Enter, and when the field is left. */
  onRest?: () => void
  /** Shown when it isn't clear. */
  problem: string
  /** Then an empty field is fine too, and gives null. This stands in it. */
  empty?: string
  className?: string
  /** Only for screen readers, where the words beside it say it already. */
  isLabelHidden?: boolean
}

/** A field for a time, a length or a number: type it, or use minus and plus or the arrow keys. */
export function StepField(props: StepFieldProps) {
  const { label, steps, value, write, read, step, onChange, onRest, problem, empty, className = '', isLabelHidden = false } = props
  // Only while something is being typed. Everything that is understood counts at once.
  const [typed, setTyped] = useState<string | null>(null)
  const [isAsked, setAsked] = useState(false)
  const field = useId()
  /** The mouse or a finger is just coming into the field. */
  const comes = useRef(false)

  const isEmpty = typed !== null && typed.trim() === ''
  const isWrong = typed !== null && (isEmpty ? empty === undefined : read(typed) === null)

  const change = (text: string) => {
    setTyped(text)
    setAsked(false)
    const next = read(text)
    if (next !== null || (empty !== undefined && text.trim() === '')) onChange(next, true)
  }
  const go = (by: 1 | -1, isHeld: boolean) => {
    setTyped(null)
    onChange(step(value, by), isHeld)
  }
  const tidy = () => {
    if (isWrong) setAsked(true)
    else setTyped(null)
  }
  const onBlur = (event: FocusEvent) => {
    tidy()
    // On the way to its own minus or plus it goes on, and rests when that is let go.
    if (!event.currentTarget.parentElement?.contains(event.relatedTarget)) onRest?.()
  }
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault()
      go(event.key === 'ArrowUp' ? 1 : -1, false)
    } else if (event.key === 'Enter') {
      // Enter also closes a sheet, but not with something in it that isn't clear.
      if (isWrong) event.preventDefault()
      tidy()
      onRest?.()
    }
  }

  const less = useHold(() => go(-1, true), onRest)
  const more = useHold(() => go(1, true), onRest)
  return (
    <div className={className}>
      <label htmlFor={field} className={isLabelHidden ? 'sr-only' : 'mb-1.5 block text-lg text-soft'}>
        {label}
      </label>
      <div className="step-field">
        <RoundButton label={steps[0]} kind="quiet" tabIndex={-1} {...less}>
          <Minus className="size-5" />
        </RoundButton>
        <input
          id={field}
          autoComplete="off"
          placeholder={empty}
          value={typed ?? (value === null ? '' : write(value))}
          aria-invalid={isWrong && isAsked}
          aria-describedby={`${field}-words`}
          onChange={(event) => change(event.target.value)}
          onPointerDown={({ currentTarget }) => {
            comes.current = currentTarget !== document.activeElement
          }}
          onFocus={({ target }) => target.select()}
          // In Safari nothing is marked any more when that click is over. A second click goes to a place in the text.
          onClick={({ currentTarget }) => comes.current && currentTarget.select()}
          onBlur={onBlur}
          onKeyDown={onKeyDown}
        />
        <RoundButton label={steps[1]} kind="quiet" tabIndex={-1} {...more}>
          <Plus className="size-5" />
        </RoundButton>
      </div>
      <p id={`${field}-words`} className="text-base text-warm" aria-live="polite">
        {isWrong && isAsked && problem}
      </p>
    </div>
  )
}
