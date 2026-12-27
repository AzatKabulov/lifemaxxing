import { areaOf, clockTime, clockWords, formatDay, lengthOf, lifeMinutes, type Block, type Day, type Line, type Tables } from '@lifemaxxing/core'
import { Check } from 'lucide-react'
import { createElement, memo } from 'react'
import { iconNamed } from '../parts/icons.ts'

/** The same thing can stand on several days, so its day belongs to its name. */
export const blockKey = (day: Day, id: string) => `${day}/${id}`

/** Below this height there is only room for one row of words. (min) */
const LOW = 45
/** How many rows a name can have above the time: an hour is 5 rem high, a row 1.35, and the time with the edges 1.9. */
const rowsFor = (long: number) => Math.max(1, Math.floor(((long * 5) / 60 - 1.9) / 1.35))

/** "14:00 to 15:00". */
export function timeWords(rows: Tables, line: Line): string {
  if (line.start_min === null) return 'anytime'
  const end = clockTime(lifeMinutes(rows, line.start_min) + lengthOf(line))
  return `${clockWords(rows, line.start_min)} to ${clockWords(rows, end)}`
}

/** What a screen reader says: "Gym, 14:00 to 15:00, flexible, Body, done". */
function fullWords(rows: Tables, line: Line): string {
  const area = areaOf(rows, line)?.name
  return [line.title, timeWords(rows, line), line.timing === 'flexible' && 'flexible', area, line.item ? null : 'habit', line.status === 'done' && 'done']
    .filter(Boolean)
    .join(', ')
}

interface LineBoxProps {
  rows: Tables
  day: Day
  line: Line
  onOpen: (line: Line, day: Day) => void
}

/** What both kinds have in common: how the line looks, and that it opens. */
const boxOf = ({ rows, day, line, onOpen }: LineBoxProps) => ({
  type: 'button' as const,
  'data-block': blockKey(day, line.id),
  'data-done': line.status === 'done' ? '' : undefined,
  'data-stays': line.item ? undefined : '',
  'data-loose': line.timing === 'flexible' ? '' : undefined,
  'aria-label': fullWords(rows, line),
  onClick: () => onOpen(line, day),
})

function Mark({ rows, line }: Pick<LineBoxProps, 'rows' | 'line'>) {
  if (line.status === 'done') return <Check className="week-mark" />
  const area = areaOf(rows, line)
  if (!area) return null
  return createElement(iconNamed(area.icon), { className: 'week-mark' })
}

/** Something of a day without a time. */
export function AnytimeChip(props: LineBoxProps) {
  return (
    <button {...boxOf(props)} className="week-chip">
      <span>{props.line.title}</span>
      <Mark {...props} />
    </button>
  )
}

function BlockBox({ block, ...props }: Omit<LineBoxProps, 'line'> & { block: Block }) {
  const { line, from, to, lane, lanes } = block
  const { rows } = props
  return (
    <button
      {...boxOf({ ...props, line })}
      className="week-block"
      data-low={to - from < LOW ? '' : undefined}
      style={{ '--from': from, '--long': to - from, '--lane': lane, '--lanes': lanes, '--rows': rowsFor(to - from) }}
    >
      <b>{line.title}</b>
      <Mark rows={rows} line={line} />
      <time>{to - from < LOW ? clockWords(rows, line.start_min!) : timeWords(rows, line)}</time>
    </button>
  )
}

interface DayColumnProps {
  rows: Tables
  day: Day
  isToday: boolean
  blocks: readonly Block[]
  onOpen: (line: Line, day: Day) => void
}

/** The hours of one day. It is only drawn again when something in this day is new. */
export const DayColumn = memo(function DayColumn({ rows, day, isToday, blocks, onOpen }: DayColumnProps) {
  return (
    <div role="group" aria-label={formatDay(day)} className="week-column" data-day={day} data-today={isToday ? '' : undefined}>
      {blocks.map((block) => (
        <BlockBox key={block.line.id} rows={rows} day={day} block={block} onOpen={onOpen} />
      ))}
    </div>
  )
})
