import { addItem, finishItem } from './actions.ts'
import { apply, rowId, type Change, type World } from './changes.ts'
import { todayOf } from './day.ts'
import { usualOf, type Usual } from './known.ts'
import type { Item } from './rows.ts'
import { findMetric } from './start.ts'
import type { Day } from './time.ts'
import { findNamed, NOT_YET, tickNamed, type Thing, type Understood } from './typing.ts'

// The pills of "Move my body". One tap does the same as typing "walk done".

export const MOVES = ['Walk', 'Run', 'Gym', 'Yoga'] as const
export type Move = (typeof MOVES)[number]

interface Tapped {
  word: Move
  day: Day
}

/** "Gym with a friend" is meant too, but "Buy gym shoes" is no workout. */
const named = (world: World, { word, day }: Tapped) => ({
  text: word,
  day,
  fits: (item: Item) => item.metric_id === findMetric(world.rows, 'workout_min')?.id,
})

/** Like the last time. But a pill always counts minutes, also when the last one had no length or counted something else. */
function usualMove(world: World, word: Move): Usual {
  const last = usualOf(world.rows, word)
  const start = usualOf({ ...world.rows, items: new Map() }, word)
  return { ...start, length_min: last.length_min ?? start.length_min, area_id: last.area_id ?? start.area_id }
}

function addDone(world: World, { word, day }: Tapped): Change[] {
  const added = addItem(world, { title: word, day, ...usualMove(world, word) })
  return [...added, ...finishItem({ ...world, rows: apply(world.rows, added) }, { id: rowId(added[0]!) })]
}

/** Ticks the open line of that day with this name, or adds a finished one with its usual length. Never the same twice. */
export function moveNow(world: World, tapped: Tapped): Understood {
  const thing: Thing =
    tapped.day > todayOf(world) ? NOT_YET : (tickNamed(world, named(world, tapped)) ?? { lines: [tapped.word], changes: addDone(world, tapped) })
  return typeof thing === 'string' ? { lines: [], changes: [], problem: thing } : { ...thing, problem: null }
}

export interface MovePill {
  word: Move
  /** What a tap counts, in minutes. */
  length: number | null
  /** It was done on that day, and nothing with this name is open any more. */
  isDone: boolean
}

export const movesOf = (world: World, day: Day): MovePill[] =>
  MOVES.map((word) => {
    const found = findNamed(world, named(world, { word, day }))
    const line = typeof found === 'string' ? null : found
    return { word, length: line ? line.length_min : usualMove(world, word).length_min, isDone: line?.status === 'done' }
  })
