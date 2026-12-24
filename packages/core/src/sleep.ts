/** How many minutes of sleep are the goal, as a range: 7 to 9 hours is { from: 420, to: 540 }. */
export interface SleepGoal {
  from: number
  to: number
}

export type SleepWord = 'Poor' | 'Fair' | 'Good' | 'Great'

const FAR_UNDER = 90
const FIRST_HOUR = 60

/** More sleep than the goal is still good, but it is marked as a long night. */
export function sleepWord(minutes: number, goal: SleepGoal): { word: SleepWord; long: boolean } {
  if (minutes < goal.from - FAR_UNDER) return { word: 'Poor', long: false }
  if (minutes < goal.from) return { word: 'Fair', long: false }
  if (minutes > goal.to) return { word: 'Good', long: true }
  return { word: minutes < goal.from + FIRST_HOUR ? 'Good' : 'Great', long: false }
}

/** The dial goes from no sleep at all to 12 hours, in steps of 15 minutes. */
export const DIAL_MAX = 12 * 60
export const DIAL_STEP = 15

/** Where the goal ends on the dial. Longer nights share the short rest. */
const GOAL_END = 0.92

/** Each word gets a quarter of the dial, so the zone around the goal is easy to hit. */
function corners(goal: SleepGoal): [minutes: number, place: number][] {
  const great = goal.from + FIRST_HOUR
  return [
    [0, 0],
    [goal.from - FAR_UNDER, 0.25],
    [goal.from, 0.5],
    ...(great < goal.to ? ([[great, 0.75]] as [number, number][]) : []),
    [goal.to, GOAL_END],
    [DIAL_MAX, 1],
  ]
}

const between = (value: number, [a, x]: [number, number], [b, y]: [number, number]) => x + ((value - a) / (b - a)) * (y - x)

/** Minutes of sleep to a place on the dial, 0 to 1. */
export function dialPlace(minutes: number, goal: SleepGoal): number {
  const points = corners(goal)
  const value = Math.min(DIAL_MAX, Math.max(0, minutes))
  const next = Math.max(1, points.findIndex(([at]) => value <= at))
  return between(value, points[next - 1]!, points[next]!)
}

/** A place on the dial to minutes of sleep, in steps of 15 minutes. */
export function dialMinutes(place: number, goal: SleepGoal): number {
  const points = corners(goal).map(([minutes, at]): [number, number] => [at, minutes])
  const value = Math.min(1, Math.max(0, place))
  const next = Math.max(1, points.findIndex(([at]) => value <= at))
  return Math.round(between(value, points[next - 1]!, points[next]!) / DIAL_STEP) * DIAL_STEP
}
