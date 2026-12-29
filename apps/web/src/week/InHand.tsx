import { lengthOf, LEAST, type Line, type Tables } from '@lifemaxxxing/core'
import { motion, type MotionValue } from 'motion/react'
import { createPortal } from 'react-dom'
import type { Held } from '../parts/useDrag.ts'
import { Face, lookOf, LOW, rowsFor } from './DayColumn.tsx'
import type { Goal } from './useWeekDrag.ts'

interface InHandProps {
  rows: Tables
  held: Held
  x: MotionValue<number>
  y: MotionValue<number>
  /** As it would be there. */
  line: Line
  /** Where it comes from things have no time, so it is as low as one row. */
  wasLow: boolean
  goal: Goal | null
  /** How big it is in its new place, as soon as it was let go. */
  size: { width: number; height: number } | null
}

/**
 * The copy that follows the hand, above the whole page. Between the hours it is as high as it is long, above them it is
 * one row. When it gets smaller, the hand still holds it.
 */
export function InHand({ rows, held, x, y, line, wasLow, goal, size }: InHandProps) {
  const [across, down] = held.grip.split(' ').map((part) => Number.parseFloat(part)) as [number, number]
  const isRow = goal ? (goal.to?.start_min ?? null) === null : wasLow
  const wide = goal && wasLow && !isRow ? goal.wide : held.width
  const long = Math.max(LEAST, lengthOf(line))
  const place = size
    ? { width: size.width, height: size.height }
    : {
        width: wide,
        height: isRow ? (wasLow ? held.height : undefined) : undefined,
        translate: `${across * (1 - wide / held.width)}px ${isRow && !wasLow ? `max(0px, ${down}px - 1rem)` : '0px'}`,
      }
  return createPortal(
    <motion.div className="week-hand" data-leaves={held.leaves} style={{ x, y, left: held.left, top: held.top }} aria-hidden="true" inert>
      <div
        className="week-block"
        {...lookOf(line)}
        data-low={isRow || long < LOW ? '' : undefined}
        data-row={isRow ? '' : undefined}
        style={{ '--long': long, '--rows': rowsFor(long), ...place }}
      >
        <Face rows={rows} line={line} isLow={isRow || long < LOW} />
      </div>
    </motion.div>,
    document.body,
  )
}
