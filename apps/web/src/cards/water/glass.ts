// The glass of the approved preview. All numbers are in the units of its drawing.

export const WIDTH = 118
export const HEIGHT = 178
export const SHAPE = 'M8,10 L110,10 L98,158 Q97,170 85,170 L33,170 Q21,170 20,158 Z'

/** How far down the bottom is. Heights of the water are counted up from here. */
export const BOTTOM = 170
/** So high stands the water when the goal is reached. Above it there is a little room for waves. */
export const FULL = 153

/** The sides are straight lines from here to there. */
const LOW = { height: 12, left: 20, right: 98 }
const HIGH = { height: 160, left: 8, right: 110 }

/** Where the sides of the glass are at this height. */
export function wallsAt(height: number): [left: number, right: number] {
  const share = (height - LOW.height) / (HIGH.height - LOW.height)
  return [LOW.left + (HIGH.left - LOW.left) * share, LOW.right + (HIGH.right - LOW.right) * share]
}

const [left, right] = wallsAt(0)
const FLOOR = right - left
/** How much wider the glass gets with each step up. */
const WIDER = (HIGH.right - HIGH.left - (LOW.right - LOW.left)) / (HIGH.height - LOW.height)
const amountTo = (height: number) => FLOOR * height + (WIDER / 2) * height ** 2
const WHOLE = amountTo(FULL)

/** How high the water stands, for how much of the goal is in it. The glass is wider at the top, so it rises slower there. */
export function heightOf(part: number): number {
  if (!(part > 0)) return 0
  return (Math.sqrt(FLOOR ** 2 + 2 * WIDER * WHOLE * Math.min(1, part)) - FLOOR) / WIDER
}

/** Where on the surface something is: 0 at the left side of the glass, 1 at the right one. */
export function placeOf(x: number, height: number): number {
  const [from, to] = wallsAt(height)
  return Math.min(1, Math.max(0, (x - from) / (to - from)))
}
