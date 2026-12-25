import {
  addDays,
  addItem,
  addTask,
  apply,
  finishItem,
  firstStart,
  lengthOf,
  lifeMinutes,
  logMetric,
  NO_ROWS,
  nowOf,
  rowId,
  todayOf,
  usualOf,
  type Action,
  type Change,
  type Day,
  type Item,
  type ItemFields,
  type World,
} from '@lifemaxxing/core'
import type { Server } from '@lifemaxxing/data'
import { makeTwin } from '@lifemaxxing/data/twin'
import { getLook } from '../look/look.ts'
import { timezone } from '../now.ts'

// The demo copy: no login, a made-up day, and a made-up server that keeps its rows in this browser. Not part of the real site.

export const DEMO_USER = '00000000-0000-4000-8000-000000000001'

/** A test can take the server away with this, also while the page is loaded again. */
const OFF = 'twin-off'

const isOnline = () => navigator.onLine && localStorage.getItem(OFF) === null

type Line = ItemFields & { title: string }
const h = (hours: number, minutes = 0) => hours * 60 + minutes

/** The day of the approved preview. */
const LINES: Line[] = [
  { title: 'Morning start', start_min: h(7) },
  { title: 'Vitamin D, Omega-3', start_min: h(7, 30) },
  { title: 'Deep work', start_min: h(9) },
  { title: 'Read 20 pages' },
  { title: 'Gym', timing: 'flexible', start_min: h(14), window_from: h(12), window_to: h(18) },
  { title: 'Call Mum', start_min: h(16, 30), length_min: 20 },
  { title: 'Evening close', start_min: h(22, 30), length_min: 5 },
]
const QUICK = ['Buy milk', 'Water the plants', 'Call the dentist']

/** What was done in the two weeks before, and on every how many days. */
const BEFORE: [every: number, line: Line][] = [
  [1, { title: 'Deep work', start_min: h(9) }],
  [1, { title: 'Walk', start_min: h(12, 30) }],
  [1, { title: 'Read 20 pages' }],
  [2, { title: 'Gym', start_min: h(14) }],
  [2, { title: 'Meditate', start_min: h(7, 15) }],
  [2, { title: 'Cook dinner', start_min: h(18, 30), length_min: 45 }],
  [3, { title: 'Plan tomorrow', start_min: h(21), length_min: 10 }],
]
const DAYS_BEFORE = 14
const GLASS = 250

/** Everything of today that lies in the past is done. */
function madeUpDay(start: World): Change[] {
  const changes: Change[] = []
  let world = start
  const act = <Input>(action: Action<Input>, input: Input): Change[] => {
    const next = action(world, input)
    changes.push(...next)
    world = { ...world, rows: apply(world.rows, next) }
    return next
  }
  const plan = (day: Day, line: Line, isDone: (item: Item) => boolean) => {
    const [added] = act(addItem, { day, ...usualOf(world.rows, line.title), ...line })
    const item = world.rows.items.get(rowId(added!))!
    if (isDone(item)) act(finishItem, { id: item.id })
  }

  const { color, sound, lessMotion } = getLook()
  act(firstStart, { timezone: world.timezone, color, sound, less_motion: lessMotion })
  const today = todayOf(world)
  for (let back = DAYS_BEFORE; back > 0; back--) {
    const day = addDays(today, -back)
    for (const [every, line] of BEFORE) if (back % every === 0) plan(day, line, () => true)
    act(logMetric, { metric: 'water_ml', value: GLASS * (4 + (back % 3)), day })
  }
  const isOver = (item: Item) => item.start_min !== null && lifeMinutes(world.rows, item.start_min) + lengthOf(item) <= nowOf(world)
  for (const line of LINES) plan(today, line, isOver)
  for (const title of QUICK) act(addTask, { title })
  for (let glass = 0; glass < 4; glass++) act(logMetric, { metric: 'water_ml', value: GLASS })
  return changes
}

/** A test can put its own rows into `localStorage` first. Then there is no made-up day. */
export async function openDemo(): Promise<{ userId: string; server: Server }> {
  const twin = { userId: DEMO_USER, keep: localStorage }
  if (localStorage.getItem('twin') === null) {
    const world: World = { rows: NO_ROWS, now: new Date(), timezone: timezone(), userId: DEMO_USER, newId: () => crypto.randomUUID() }
    await makeTwin(twin).save(madeUpDay(world))
  }
  return { userId: DEMO_USER, server: makeTwin({ ...twin, isOnline }) }
}
