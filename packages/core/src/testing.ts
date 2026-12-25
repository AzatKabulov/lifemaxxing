import { apply, NO_ROWS, type Change, type Tables, type World } from './changes.ts'
import { firstStart } from './start.ts'

interface Setup {
  now?: string
  timezone?: string
  rows?: Tables
}

/** Only for tests: a world with a clock that stands still and ids that count up. It is Wednesday, 09:00. */
export function makeWorld({ now = '2027-03-10T09:00:00.000Z', timezone = 'UTC', rows = NO_ROWS }: Setup = {}): World {
  let count = 0
  return {
    rows,
    now: new Date(now),
    timezone,
    userId: '00000000-0000-4000-8000-000000000001',
    newId: () => {
      count += 1
      return `00000000-0000-4000-9000-${String(count).padStart(12, '0')}`
    },
  }
}

/** The same world a moment later, when these changes have happened. */
export const after = (world: World, changes: readonly Change[]): World => ({ ...world, rows: apply(world.rows, changes) })

/** A world after the first start: with a profile, areas, metrics and goals, but without anything to do. */
export function startedWorld(setup: Setup = {}): World {
  const world = makeWorld(setup)
  const laptop = { timezone: world.timezone, color: 'phthalo', sound: true, less_motion: false } as const
  return after(world, firstStart(world, laptop))
}

/** Random whole numbers from 0 up to, but not including, `sides`. The same start gives the same numbers every time. */
export function dice(start: number): (sides: number) => number {
  let seed = start * 7919
  return (sides) => {
    seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648
    return Math.floor((seed / 2_147_483_648) * sides)
  }
}
