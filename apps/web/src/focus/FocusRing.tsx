import type { RoundNow } from '@lifemaxxing/core'
import type { Ref } from 'react'
import { DotSigns, dotsWidth } from '../parts/Digits.tsx'

// The ring of the approved preview: 176 wide, with the time in dots in its middle.
const SIZE = 176
const MIDDLE = SIZE / 2
const RADIUS = 78
const AROUND = 2 * Math.PI * RADIUS
const DOTS_HIGH = 70
const DOT = 0.51
/** A long time like 100:00 gets smaller, so it always stays inside the ring. */
const WIDEST = 128

interface FocusRingProps {
  ref: Ref<HTMLDivElement>
  /** How it stands, or `ready` before a start. */
  is: RoundNow['is'] | 'ready'
  /** How much of the ring is left, 0 to 1. */
  part: number
  /** "17:30" */
  time: string
  /** A few words under the time. */
  words: string
}

/** The time that is left. The ring gets shorter with it. */
export function FocusRing({ ref, is, part, time, words }: FocusRingProps) {
  const width = dotsWidth(time)
  const scale = Math.min(DOT, WIDEST / width)
  return (
    <div ref={ref} className="focus-ring" data-is={is}>
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} role="timer" aria-label={is === 'ready' ? `${time}, ${words}` : `${time} left, ${words}`}>
        <circle cx={MIDDLE} cy={MIDDLE} r={RADIUS} className="focus-track" />
        <circle
          cx={MIDDLE}
          cy={MIDDLE}
          r={RADIUS}
          className="focus-arc"
          strokeDasharray={AROUND}
          transform={`rotate(-90 ${MIDDLE} ${MIDDLE})`}
          style={{
            strokeDashoffset: AROUND * (1 - part),
            // A round line of length zero would still be a dot.
            visibility: part === 0 ? 'hidden' : undefined,
          }}
        />
        <g className="dot-glow" transform={`translate(${MIDDLE - (width * scale) / 2} ${MIDDLE - (DOTS_HIGH * scale) / 2 - 6}) scale(${scale})`}>
          <DotSigns value={time} />
        </g>
        <text x={MIDDLE} y={MIDDLE + 37} textAnchor="middle" fontSize="16">
          {words}
        </text>
      </svg>
    </div>
  )
}
