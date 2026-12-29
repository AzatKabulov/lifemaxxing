import { DOT_ROWS, dotText, GLYPHS } from '@lifemaxxxing/core'

// Inside, dots are 10 apart. A dot is a little smaller than its place, like in the preview.
const APART = 10
const RADIUS = 4.25
const HEIGHT = DOT_ROWS * APART

/** Dots that are off are there too, so that a change only fades the dots that differ. */
const Dots = ({ rows }: { rows: readonly string[] }) =>
  rows.flatMap((row, y) =>
    row.split('').map((dot, x) => (
      <circle
        key={`${x}-${y}`}
        cx={x * APART + RADIUS}
        cy={y * APART + RADIUS}
        r={RADIUS}
        data-on={dot === '1' ? '' : undefined}
        style={{ transitionDelay: `calc(var(--late, 0ms) + ${(x + y) * 7}ms)` }}
      />
    )),
  )

/** The signs alone, for use inside another drawing. They start at 0,0 and are 70 high. */
export function DotSigns({ value }: { value: string }) {
  const { signs } = dotText(value)
  // Counted from the right, so 9 to 10 adds a digit on the left and keeps the others.
  return signs.map(({ rows, x }, i) => (
    <g key={signs.length - i} className="dots" transform={`translate(${x * APART} 0)`}>
      <Dots rows={rows} />
    </g>
  ))
}

export const dotsWidth = (value: string) => dotText(value).columns * APART - (APART - 2 * RADIUS)

const FAR = 4
/** From one digit of a wheel to the next. moves.css turns the wheel by the same 90. */
const TURN = HEIGHT + 2 * APART

interface WheelProps {
  /** How often it has turned: 123 pages are 123 turns of the last wheel, 12 of the one before and 1 of the first. */
  turn: number
  x: number
  /** The last wheel starts with a 0, the others with an empty place. */
  last: boolean
}

/** One digit of a counter. Its neighbours stand above and below, so a fast count is one long turn. */
function Wheel({ turn, x, last }: WheelProps) {
  const near = Array.from({ length: 2 * FAR + 1 }, (_, i) => turn - FAR + i).filter((n) => n > 0 || (n === 0 && last))
  return (
    <svg x={x * APART} y={0} width={5 * APART} height={HEIGHT} overflow="hidden">
      <g className="wheel" style={{ '--turn': turn }}>
        {near.map((n) => (
          <g key={n} transform={`translate(0 ${n * TURN})`}>
            {GLYPHS[n % 10]!.flatMap((row, y) =>
              row
                .split('')
                .map((dot, i) => dot === '1' && <circle key={`${i}-${y}`} cx={i * APART + RADIUS} cy={y * APART + RADIUS} r={RADIUS} />),
            )}
          </g>
        ))}
      </g>
    </svg>
  )
}

interface DigitsProps {
  value: string
  /** The distance between two dots in rem. 0.75 is the size of the water number in the preview. */
  size?: number
  /** What a screen reader says instead of the bare number. */
  label?: string
  className?: string
}

/** A number made of dots. When it changes, only the dots that differ do. */
export function Digits({ value, size = 0.75, label = value, className = '' }: DigitsProps) {
  const { columns } = dotText(value)
  return (
    <svg
      className={`digits dot-glow ${className}`}
      role="img"
      aria-label={label}
      viewBox={`0 0 ${columns * APART} ${HEIGHT}`}
      style={{ width: `${columns * size}rem`, height: `${DOT_ROWS * size}rem` }}
    >
      <DotSigns value={value} />
    </svg>
  )
}

interface CounterDigitsProps {
  value: number
  size?: number
  label: string
}

/** A whole number that rolls like a counter. */
export function CounterDigits({ value, size = 0.5, label }: CounterDigitsProps) {
  const text = String(value)
  const columns = text.length * 6 - 1
  return (
    <svg
      className="digits dot-glow"
      role="img"
      aria-label={label}
      viewBox={`0 0 ${columns * APART} ${HEIGHT}`}
      style={{ width: `${columns * size}rem`, height: `${DOT_ROWS * size}rem` }}
    >
      {text.split('').map((_, i) => {
        const place = text.length - 1 - i
        return <Wheel key={place} turn={Math.floor(value / 10 ** place)} x={i * 6} last={place === 0} />
      })}
    </svg>
  )
}
