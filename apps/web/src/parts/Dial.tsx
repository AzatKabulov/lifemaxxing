import { DIAL_MAX, DIAL_STEP, dialMinutes, dialPlace, formatLength, sleepWord, type SleepGoal } from '@lifemaxxxing/core'
import { animate, motionValue } from 'motion/react'
import { memo, useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { lessMotion } from '../look/look.ts'
import { play } from '../look/sounds.ts'
import { SPRING } from '../look/timing.ts'
import { DotSigns, dotsWidth } from './Digits.tsx'
import { useRest } from './useRest.ts'

// The drawing of design/preview.html
const X = 284
const Y = 262
const OUTER = 222
const INNER = 188
const HANDLE = (OUTER + INNER) / 2
const LINES = 60
const WORDS = [
  ['Poor', 157],
  ['Fair', 112],
  ['Good', 68],
  ['Great', 23],
] as const

const point = (radius: number, degrees: number) => {
  const turn = (degrees * Math.PI) / 180
  return [X + radius * Math.cos(turn), Y - radius * Math.sin(turn)] as const
}
const lines = Array.from({ length: LINES + 1 }, (_, i) => i)
  .filter((i) => ![15, 30, 45].includes(i))
  .map((i) => {
    const [x1, y1] = point(OUTER, 180 - (180 * i) / LINES)
    const [x2, y2] = point(INNER, 180 - (180 * i) / LINES)
    return { i, x1, y1, x2, y2 }
  })

function wedge(place: number) {
  const reach = OUTER + 8
  const [x, y] = point(reach, 180 - 180 * place)
  return `M${X},${Y} L${X - reach},${Y} A${reach},${reach} 0 0 1 ${x.toFixed(2)},${y.toFixed(2)} Z`
}

/** Everything that doesn't change by itself. `Dial` moves the wedge and the handle, and lights the lines. */
const Scale = memo(function Scale() {
  const light = useId()
  return (
    <>
      <defs>
        <radialGradient id={light} gradientUnits="userSpaceOnUse" cx={X} cy={Y} r={OUTER}>
          <stop offset="0.25" stopColor="var(--a2)" stopOpacity="0" />
          <stop offset="1" stopColor="var(--a2)" stopOpacity="0.62" />
        </radialGradient>
      </defs>
      <path data-part="wedge" fill={`url(#${light})`} />
      {lines.map(({ i, ...ends }) => (
        <g key={i}>
          <line className="dial-line" {...ends} />
          <line className="dial-halo" data-line={i} {...ends} />
          <line className="dial-lit" data-line={i} {...ends} />
        </g>
      ))}
      <g data-part="handle">
        <circle cx={X - HANDLE} cy={Y} r="23" fill="rgb(255 255 255 / 0.22)" stroke="#fff" strokeWidth="3" />
        <circle cx={X - HANDLE} cy={Y} r="7" fill="#fff" />
      </g>
      {WORDS.map(([name, degrees]) => {
        const [x, y] = point(OUTER + 30, degrees)
        return (
          <text key={name} x={x} y={y} fill="#fff" fontSize="20" textAnchor="middle" transform={`rotate(${90 - degrees} ${x} ${y})`}>
            {name}
          </text>
        )
      })}
    </>
  )
})

const KEYS: Record<string, number> = {
  ArrowRight: DIAL_STEP,
  ArrowUp: DIAL_STEP,
  ArrowLeft: -DIAL_STEP,
  ArrowDown: -DIAL_STEP,
  PageUp: 60,
  PageDown: -60,
  Home: -DIAL_MAX,
  End: DIAL_MAX,
}

const clock = (minutes: number) => `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`

interface DialProps {
  label: string
  /** Minutes of sleep, or null when nothing is known yet. */
  minutes: number | null
  goal: SleepGoal
  /** Which night it is. When another one opens, what was moved with the keys is saved for the one before. */
  id?: string
  /** Every step while it moves, for words that change along, and null when it rests. */
  onMove?: (minutes: number | null) => void
  /** The value to save: once it was let go, or a moment after the last key. */
  onChange: (minutes: number) => void
}

/** Drag the handle in steps of 15 minutes. One spring moves the handle, the wedge and the lines together. */
export function Dial({ label, minutes, goal, id, onMove, onChange }: DialProps) {
  const dial = useRef<HTMLDivElement>(null)
  const { moved: moving, move, rest, drop } = useRest<number>({
    id,
    save(value) {
      onMove?.(null)
      if (value !== minutes) onChange(value)
    },
  })
  const [place] = useState(() => motionValue(0))
  const known = moving ?? minutes
  const shown = known ?? goal.from
  const goalPlace = known === null ? 0 : dialPlace(shown, goal)

  useEffect(() => {
    const drawing = dial.current
    if (!drawing) return
    const handle = drawing.querySelector<SVGGElement>('[data-part="handle"]')
    const fill = drawing.querySelector<SVGPathElement>('[data-part="wedge"]')
    const marks = [...drawing.querySelectorAll<SVGLineElement>('[data-line]')]
    const draw = (value: number) => {
      handle?.setAttribute('transform', `rotate(${(180 * value).toFixed(2)} ${X} ${Y})`)
      fill?.setAttribute('d', wedge(Math.max(0, value)))
      for (const mark of marks) mark.toggleAttribute('data-on', value > 0 && Number(mark.dataset.line) / LINES <= value + 0.001)
    }
    draw(place.get())
    return place.on('change', draw)
  }, [place])

  useEffect(() => {
    if (lessMotion()) {
      place.set(goalPlace)
      return
    }
    const move = animate(place, goalPlace, moving === null ? SPRING.soft : SPRING.snap)
    return () => move.stop()
  }, [place, goalPlace, moving])

  const moveTo = (next: number, isHeld: boolean) => {
    const value = Math.min(DIAL_MAX, Math.max(0, next))
    if (value === moving) return
    if (value !== known) play('click')
    move(() => value, isHeld)
    onMove?.(value)
  }
  const cancel = () => {
    drop()
    onMove?.(null)
  }

  const fromPointer = (event: PointerEvent<HTMLDivElement>, starting = false) => {
    const box = event.currentTarget.getBoundingClientRect()
    const size = 580 / box.width
    const across = (event.clientX - box.left) * size - 6 - X
    const up = Y - ((event.clientY - box.top) * size - 10)
    // A press on the number in the middle is not meant for the handle.
    if (starting && Math.hypot(across, up) < INNER - 60) return
    event.currentTarget.setPointerCapture(event.pointerId)
    // Under the middle it holds on to the nearer end.
    const degrees = up <= 0 ? (across < 0 ? 180 : 0) : (Math.atan2(up, across) * 180) / Math.PI
    moveTo(dialMinutes(1 - degrees / 180, goal), true)
  }

  const onKeyDown = (event: KeyboardEvent) => {
    // Alt with an arrow is the way back to the page before.
    if (event.altKey || event.ctrlKey || event.metaKey) return
    if (event.key === 'Enter') return rest()
    const isAway = event.key === 'Escape' && moving !== null
    const change = KEYS[event.key]
    if (!change && !isAway) return
    event.preventDefault()
    if (isAway) cancel()
    else moveTo(shown + (known === null ? 0 : change!), false)
  }

  const text = known === null ? '' : clock(shown)
  const wide = dotsWidth(text) * 1.06
  const { word, long } = sleepWord(shown, goal)

  return (
    <div
      ref={dial}
      className="dial"
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={DIAL_MAX}
      aria-valuenow={shown}
      aria-valuetext={known === null ? 'Not logged yet' : `${formatLength(shown)}, ${long ? 'long night' : word.toLowerCase()}`}
      onPointerDown={(event) => event.button === 0 && fromPointer(event, true)}
      onPointerMove={(event) => event.currentTarget.hasPointerCapture(event.pointerId) && fromPointer(event)}
      onPointerUp={rest}
      onPointerCancel={cancel}
      onKeyDown={onKeyDown}
      onBlur={rest}
    >
      <svg viewBox="-6 -10 580 284" aria-hidden="true">
        <Scale />
        {known === null ? (
          <text x={X} y={Y - 40} fill="#fff" fontSize="24" textAnchor="middle">
            How long did you sleep?
          </text>
        ) : (
          <>
            <g className="dot-glow" transform={`translate(${X - wide / 2 - 14} ${Y - 92}) scale(1.06)`}>
              <DotSigns value={text} />
            </g>
            <g transform={`translate(${X + wide / 2 + 2} ${Y - 54}) scale(0.5)`} opacity="0.75">
              <DotSigns value="h" />
            </g>
          </>
        )}
      </svg>
    </div>
  )
}
