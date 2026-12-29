import { areaOf, clockTime, clockWords, formatDay, lengthOf, lifeMinutes, type Block, type Day, type Line, type Tables } from '@lifemaxxxing/core'
import { Check } from 'lucide-react'
import { createElement, memo } from 'react'
import { iconNamed } from '../parts/icons.ts'
import { blockKey, type DayView } from './views.ts'

/** Below this height there is only room for one row of words. (min) */
export const LOW = 45
/** How many rows a name can have above the time: an hour is 5 rem high, a row 1.35, and the time with the edges 1.9. */
export const rowsFor = (long: number) => Math.max(1, Math.floor(((long * 5) / 60 - 1.9) / 1.35))

/** "14:00" and " to 15:00". */
function timeWords(rows: Tables, line: Line): [start: string, end: string] {
  if (line.start_min === null) return ['anytime', '']
  const end = clockTime(lifeMinutes(rows, line.start_min) + lengthOf(line))
  return [clockWords(rows, line.start_min), ` to ${clockWords(rows, end)}`]
}

/** What a screen reader says: "Gym, 14:00 to 15:00, flexible, Body, done". */
function fullWords(rows: Tables, line: Line): string {
  const area = areaOf(rows, line)?.name
  return [line.title, timeWords(rows, line).join(''), line.timing === 'flexible' && 'flexible', area, line.item ? null : 'habit', line.status === 'done' && 'done']
    .filter(Boolean)
    .join(', ')
}

/** What is in the hand: its original is a ghost, and gone as soon as the copy flies to its place. */
export interface Ghost {
  key: string
  leaves: string
}

export interface LineBoxProps {
  rows: Tables
  day: Day
  line: Line
  ghost: Ghost | undefined
  /** The one that can be reached with Tab. */
  stop: string | undefined
  onOpen: (line: Line, day: Day) => void
}

/** What both kinds have in common: how the line looks, and that it opens. */
const boxProps = ({ rows, day, line, ghost, stop, onOpen }: LineBoxProps) => {
  const key = blockKey(day, line.id)
  return {
    ...lookOf(line),
    type: 'button' as const,
    'data-block': key,
    'data-ghost': ghost?.key === key ? ghost.leaves : undefined,
    'aria-label': fullWords(rows, line),
    tabIndex: key === stop ? 0 : -1,
    onClick: () => onOpen(line, day),
  }
}

export const lookOf = (line: Line) => ({
  'data-done': line.status === 'done' ? '' : undefined,
  'data-stays': line.item ? undefined : '',
  'data-loose': line.timing === 'flexible' ? '' : undefined,
})

interface FaceProps {
  rows: Tables
  line: Line
  /** There is only room for one row of words. */
  isLow?: boolean
}

export function Mark({ rows, line }: FaceProps) {
  if (line.status === 'done') return <Check className="week-mark" />
  const area = areaOf(rows, line)
  if (!area) return null
  return createElement(iconNamed(area.icon), { className: 'week-mark' })
}

/** The words of a block, also of the copy in the hand. */
export function Face({ rows, line, isLow }: FaceProps) {
  const [start, end] = timeWords(rows, line)
  return (
    <>
      <b>{line.title}</b>
      <Mark rows={rows} line={line} />
      <time>
        {start}
        {!isLow && <span>{end}</span>}
      </time>
    </>
  )
}

const placeOf = ({ from, to, lane, lanes }: Block) => ({
  '--from': from,
  '--long': to - from,
  '--lane': lane,
  '--lanes': lanes,
  '--rows': rowsFor(to - from),
})

/** Something without a time: above the hours, or in the tray. */
export function AnytimeChip(props: LineBoxProps) {
  return (
    <button {...boxProps(props)} className="week-chip">
      <span>{props.line.title}</span>
      <Mark {...props} />
    </button>
  )
}

function BlockBox({ block, isPulled, ...props }: Omit<LineBoxProps, 'line'> & { block: Block; isPulled: boolean }) {
  const { line, from, to } = block
  const isLow = to - from < LOW
  return (
    <button
      {...boxProps({ ...props, line })}
      className="week-block"
      data-low={isLow ? '' : undefined}
      data-pulled={isPulled ? '' : undefined}
      style={placeOf(block)}
    >
      <Face rows={props.rows} line={line} isLow={isLow} />
      {line.item && line.status === 'open' && <i className="week-edge" data-edge="" />}
    </button>
  )
}

interface DayColumnProps extends Omit<LineBoxProps, 'line' | 'day'> {
  view: DayView
  isToday: boolean
  /** The block whose lower edge is held. */
  pulled: string | undefined
}

/** The hours of one day. It is only drawn again when something in this day is new. */
export const DayColumn = memo(function DayColumn({ view, isToday, pulled, ...props }: DayColumnProps) {
  const { day, blocks, shapes, slot } = view
  return (
    <div role="group" aria-label={formatDay(day)} className="week-column" data-today={isToday ? '' : undefined}>
      {blocks.map((block) => (
        <BlockBox key={block.line.id} {...props} day={day} block={block} isPulled={pulled === blockKey(day, block.line.id)} />
      ))}
      {shapes.map((block) => (
        <i key={block.line.id} className="week-shape" style={placeOf(block)} />
      ))}
      {slot && <i className="week-slot" style={placeOf(slot)} />}
    </div>
  )
})
