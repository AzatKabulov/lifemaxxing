import { useDraw } from './useDraw.ts'

interface ArcProps {
  middle: number
  radius: number
  width: number
  /** 0 to 1 */
  value: number
  color: string
}

function Arc({ middle, radius, width, value, color }: ArcProps) {
  const around = 2 * Math.PI * radius
  const share = Math.min(1, Math.max(0, value))
  return (
    <circle
      className="arc"
      cx={middle}
      cy={middle}
      r={radius}
      fill="none"
      stroke={color}
      strokeWidth={width}
      strokeLinecap="round"
      strokeDasharray={around}
      transform={`rotate(-90 ${middle} ${middle})`}
      style={{
        '--around': around,
        strokeDashoffset: around * (1 - share),
        filter: `drop-shadow(0 0 5px ${color})`,
        // A round line of length zero would still be a dot.
        visibility: share === 0 ? 'hidden' : undefined,
      }}
    />
  )
}

export interface Ring {
  key: string
  value: number
  color: string
}

const RADII = [70, 52, 34]
const WIDTH = 13

/**
 * Up to three rings inside each other, from the outside in. A place can stay free, so every ring keeps its own.
 * The words next to them say the same, so they are hidden from screen readers.
 */
export function Rings({ rings }: { rings: readonly (Ring | null)[] }) {
  const draw = useDraw<SVGSVGElement>()
  return (
    <svg {...draw} viewBox="0 0 160 160" className="size-[10.25rem] flex-none overflow-visible" aria-hidden="true">
      {RADII.map((radius, i) => {
        const ring = rings[i]
        return (
          ring && (
            <g key={ring.key}>
              <circle cx="80" cy="80" r={radius} fill="none" stroke="rgb(255 255 255 / 0.14)" strokeWidth={WIDTH} />
              <Arc middle={80} radius={radius} width={WIDTH} value={ring.value} color={ring.color} />
            </g>
          )
        )
      })}
    </svg>
  )
}

/** The day score. Nothing logged is not zero, so without a score it shows a dash. */
export function ScoreRing({ score }: { score: number | null }) {
  const draw = useDraw<SVGSVGElement>()
  return (
    <svg
      {...draw}
      viewBox="0 0 78 78"
      className="size-[5.75rem] flex-none overflow-visible"
      role="img"
      aria-label={score === null ? 'Day score: nothing logged yet' : `Day score ${score} of 100`}
    >
      <circle cx="39" cy="39" r="33" fill="rgb(0 0 0 / 0.28)" stroke="rgb(255 255 255 / 0.18)" strokeWidth="6.5" />
      <Arc middle={39} radius={33} width={6.5} value={(score ?? 0) / 100} color="var(--a)" />
      <text x="39" y="47" textAnchor="middle" fill="#fff" fontSize="24" fontWeight={score === null ? 400 : 600}>
        {score ?? '–'}
      </text>
    </svg>
  )
}
