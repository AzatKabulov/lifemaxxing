// The surface of the water, as numbers only. It knows nothing about the page or about how it is drawn.
// Heights are in the units of the drawn glass, places go from 0 at its left side to 1 at the right one.

/** So many points in a row. Each one is a spring that pulls on its neighbours. */
export const POINTS = 48

/** Always the same small step, so a slow screen gives the same waves as a fast one, and nothing can explode. */
const STEP = 1 / 240
/** After a longer pause the water goes on from where it was. */
const LONGEST = 0.1

/** How hard a point pulls on its neighbours. It makes a wave cross the glass in half a second. */
const PULL = 9000
/** How hard a point wants back to the level. */
const BACK = 25
/** What all waves lose. */
const CALM = 2.8
/** What short waves lose on top of that, so that the surface stays round. */
const THICK = 22

/** The level rises on a spring of its own: about as long as a glass sounds, and a touch too far. */
const RISE = 70
const SETTLE = 11.5

/** How wide a push is, in points. */
const WIDTH = 4.5
/** How fast the water goes down where a whole glass is poured in. */
export const POUR = 290
/** What the mouse can do: more than a small push like this one is never going on because of it. */
export const STIR = 70
/** A wave breaks here, however many glasses come at once. So the water stays in the glass. */
const HIGHEST = 13

const STILL_HEIGHT = 0.04
const STILL_SPEED = 1

export interface Water {
  /** How far each point is above the level. Together they are always 0, because no water comes or goes with a wave. */
  readonly heights: Float64Array
  readonly speeds: Float64Array
  level: number
  /** How fast the level goes up. */
  rise: number
  /** Where the level wants to be. */
  goal: number
  /** Time that was too short for a whole step. */
  rest: number
}

export const makeWater = (level: number): Water => ({
  heights: new Float64Array(POINTS),
  speeds: new Float64Array(POINTS),
  level,
  rise: 0,
  goal: level,
  rest: 0,
})

/** Pushes the surface at one place, down with a negative force. The water around it goes the other way. */
export function push({ speeds }: Water, at: number, force: number): void {
  if (!Number.isFinite(at) || !Number.isFinite(force)) return
  const middle = Math.min(1, Math.max(0, at)) * (POINTS - 1)
  const shape = speeds.map((_, i) => force * Math.exp(-(((i - middle) / WIDTH) ** 2) / 2))
  const mean = shape.reduce((sum, speed) => sum + speed, 0) / POINTS
  for (let i = 0; i < POINTS; i++) speeds[i]! += shape[i]! - mean
}

/** How much is going on: in the moving points and in the bent surface. Without a push it only gets less. */
export function energyOf({ heights, speeds }: Water): number {
  let twice = 0
  for (let i = 0; i < POINTS; i++) {
    const bend = i === 0 ? 0 : heights[i]! - heights[i - 1]!
    twice += speeds[i]! ** 2 + BACK * heights[i]! ** 2 + PULL * bend ** 2
  }
  return twice / 2
}
const MOST_STIRRED = (STIR ** 2 * WIDTH * Math.sqrt(Math.PI)) / 2

/** A small push for the mouse. It does nothing as long as there are bigger waves anyway. */
export function stir(water: Water, at: number, force: number): void {
  if (energyOf(water) < MOST_STIRRED) push(water, at, Math.min(STIR, Math.max(-STIR, force)))
}

function step(water: Water): void {
  const { heights, speeds } = water
  // At the sides of the glass a point has only one neighbour. The other one counts as equal, so waves bounce back.
  let height = heights[0]!
  let speed = speeds[0]!
  let leftHeight = height
  let leftSpeed = speed
  for (let i = 0; i < POINTS; i++) {
    const rightHeight = heights[i + 1] ?? height
    const rightSpeed = speeds[i + 1] ?? speed
    const pull = PULL * (leftHeight + rightHeight - 2 * height) + THICK * (leftSpeed + rightSpeed - 2 * speed)
    speeds[i] = speed + STEP * (pull - BACK * height - CALM * speed)
    leftHeight = height
    leftSpeed = speed
    height = rightHeight
    speed = rightSpeed
  }
  let highest = 0
  for (let i = 0; i < POINTS; i++) {
    heights[i]! += STEP * speeds[i]!
    highest = Math.max(highest, Math.abs(heights[i]!))
  }
  if (highest > HIGHEST) {
    // All points together, so that no water gets lost.
    for (let i = 0; i < POINTS; i++) {
      heights[i]! *= HIGHEST / highest
      speeds[i]! *= HIGHEST / highest
    }
  }

  water.rise += STEP * (RISE * (water.goal - water.level) - SETTLE * water.rise)
  water.level += STEP * water.rise
  if (water.level < 0) {
    water.level = 0
    water.rise = 0
  }
}

/** Lets time go by. */
export function advance(water: Water, seconds: number): void {
  if (!(seconds > 0)) return
  water.rest += Math.min(seconds, LONGEST)
  while (water.rest >= STEP) {
    step(water)
    water.rest -= STEP
  }
  if (isStill(water)) settle(water)
}

/** Nothing moves that anyone could see. */
export const isStill = ({ heights, speeds, level, rise, goal }: Water): boolean =>
  Math.abs(goal - level) < STILL_HEIGHT &&
  Math.abs(rise) < STILL_SPEED &&
  heights.every((height) => Math.abs(height) < STILL_HEIGHT) &&
  speeds.every((speed) => Math.abs(speed) < STILL_SPEED)

/** At once flat, and as high as it wants to be. */
export function settle(water: Water): void {
  water.heights.fill(0)
  water.speeds.fill(0)
  water.level = water.goal
  water.rise = 0
  water.rest = 0
}

/** How far the surface is above the level at one place. */
export function heightAt({ heights }: Water, at: number): number {
  const place = Math.min(1, Math.max(0, at)) * (POINTS - 1)
  const left = Math.min(POINTS - 2, Math.floor(place))
  return heights[left]! + (heights[left + 1]! - heights[left]!) * (place - left)
}
