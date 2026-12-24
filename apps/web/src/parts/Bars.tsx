import { useState, type CSSProperties } from 'react'
import { useDraw } from './useDraw.ts'

type Tone = 'accent' | 'warm' | 'white'
const TONES: Record<Tone, string> = { accent: 'var(--a)', warm: 'var(--w)', white: '#fff' }

const filled = (value: number): CSSProperties => ({
  transform: `translateX(${(Math.min(1, Math.max(0, value)) - 1) * 101}%)`,
})

interface BarProps {
  /** 0 to 1 */
  value: number
  tone?: Tone
  label: string
}

export function Bar({ value, tone = 'accent', label }: BarProps) {
  const draw = useDraw<HTMLDivElement>()
  const percent = Math.round(Math.min(1, Math.max(0, value)) * 100)
  return (
    <div
      {...draw}
      role="progressbar"
      aria-label={label}
      aria-valuenow={percent}
      aria-valuemin={0}
      aria-valuemax={100}
      style={{ '--tone': TONES[tone] }}
    >
      <div className="track">
        <i style={filled(value)} />
      </div>
    </div>
  )
}

interface StepProps {
  value: number
  name?: string
}

function Step({ value, name }: StepProps) {
  const full = value >= 1
  const [shown, setShown] = useState({ full, flashes: 0 })
  if (shown.full !== full) setShown({ full, flashes: shown.flashes + (full ? 1 : 0) })
  return (
    <div className="min-w-0 flex-1">
      <div className="relative">
        <div className="track">
          <i style={filled(value)} />
        </div>
        {shown.flashes > 0 && <i key={shown.flashes} className="flash" />}
      </div>
      {name && <div className="mt-2 text-base text-soft">{name}</div>}
    </div>
  )
}

interface StepsProps {
  /** How full each part is, 0 to 1, with an optional word under it. */
  parts: readonly (StepProps & { key: string })[]
  tone?: Tone
}

/** A bar in parts: glasses of water, milestones. A part that just got full flashes. */
export function Steps({ parts, tone = 'white' }: StepsProps) {
  const draw = useDraw<HTMLDivElement>()
  return (
    <div {...draw} className="flex gap-2" style={{ '--tone': TONES[tone] }}>
      {parts.map(({ key, value, name }) => (
        <Step key={key} value={value} name={name} />
      ))}
    </div>
  )
}
