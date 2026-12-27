import {
  addDays,
  addHabit,
  addItem,
  addProject,
  addStep,
  addTask,
  apply,
  findArea,
  finishItem,
  finishStep,
  firstStart,
  lengthOf,
  lifeMinutes,
  logMetric,
  MINUTES_PER_DAY,
  NO_ROWS,
  nowOf,
  pinNote,
  rowId,
  saveNote,
  slip,
  tickHabit,
  todayOf,
  usualOf,
  type Action,
  type AreaKey,
  type Change,
  type Day,
  type Item,
  type ItemFields,
  type NewHabit,
  type World,
} from '@lifemaxxing/core'
import type { Server } from '@lifemaxxing/data'
import { makeTwin } from '@lifemaxxing/data/twin'
import { getLook } from '../look/look.ts'
import { timezone } from '../now.ts'
import { checkedIn } from './demoCheckIns.ts'
import { NOTES } from './demoNotes.ts'

// The demo copy: no login, a made-up day, and a made-up server that keeps its rows in this browser. Not part of the real site.

export const DEMO_USER = '00000000-0000-4000-8000-000000000001'

/** A test can take the server away with this, also while the page is loaded again. */
const OFF = 'twin-off'

const isOnline = () => navigator.onLine && localStorage.getItem(OFF) === null

type Line = ItemFields & { title: string }
const h = (hours: number, minutes = 0) => hours * 60 + minutes

/** The day of the approved preview, without the supplements at 07:30, which are habits. */
const LINES: Line[] = [
  { title: 'Morning start', start_min: h(7) },
  { title: 'Deep work', start_min: h(9) },
  { title: 'Read 20 pages' },
  { title: 'Gym', timing: 'flexible', start_min: h(14), window_from: h(12), window_to: h(18) },
  { title: 'Call Mum', start_min: h(16, 30), length_min: 20 },
  { title: 'Evening close', start_min: h(22, 30), length_min: 5 },
]
/** The habits, and how often they were done in the two weeks before: 1 is every day, 2 every second one. */
const HABITS: { habit: NewHabit; every: number; isDone: boolean }[] = [
  { habit: { name: 'Vitamin D', card: 'supplements', at_min: h(7, 30), look: { shape: 'softgel', color: 'yellow' } }, every: 1, isDone: true },
  { habit: { name: 'Omega-3', card: 'supplements', at_min: h(7, 30), look: { shape: 'softgel', color: 'orange' } }, every: 1, isDone: true },
  { habit: { name: 'Magnesium', card: 'supplements', look: { shape: 'tablet', color: 'white' } }, every: 2, isDone: false },
  { habit: { name: 'Stretch', card: 'move' }, every: 1, isDone: true },
  { habit: { name: 'No screens in bed', card: 'sleep' }, every: 2, isDone: true },
  { habit: { name: 'Vegetables', card: 'food' }, every: 1, isDone: true },
  { habit: { name: 'Read', icon: 'book-open', counts: 'pages' }, every: 0, isDone: false },
  { habit: { name: 'Meditate', icon: 'flower-2', counts: 'calm_min' }, every: 0, isDone: false },
  { habit: { name: 'Message a friend', card: 'people' }, every: 3, isDone: false },
]
/** Clean for 34 days, with one slip after 22 of them. */
const [CLEAN_SINCE, SLIPPED] = [34, 12]

const PROJECTS: { name: string; icon: string; area: AreaKey; done: string[]; open: string[] }[] = [
  {
    name: 'Learn the guitar',
    icon: 'music',
    area: 'joy',
    done: ['Tune it', 'Learn three chords'],
    open: ['Play one easy song', 'Learn a fourth chord', 'Play for a friend'],
  },
  {
    name: 'Tidy the flat',
    icon: 'house',
    area: 'home',
    done: ['Sort the books'],
    open: ['Empty the big box', 'Give away old clothes', 'Clean the windows'],
  },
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
const STEPS = 6240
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

  const night = (day: Day, from: number, to: number) =>
    act(logMetric, { metric: 'sleep_min', value: to + MINUTES_PER_DAY - from, meta: { from, to }, day })

  const { color, sound, lessMotion } = getLook()
  act(firstStart, { timezone: world.timezone, color, sound, less_motion: lessMotion })
  const today = todayOf(world)
  const first = addDays(today, -DAYS_BEFORE)
  const newHabit = (habit: NewHabit) => rowId(act(addHabit, habit).find((change) => change.table === 'habits')!)
  const habits = HABITS.map(({ habit, every, isDone }) => {
    const id = newHabit({ ...habit, day: first })
    return { id, every, isDone, at_min: habit.at_min ?? null }
  })
  const quit = newHabit({ name: 'Sugar-free', kind: 'quit', start_day: addDays(today, -CLEAN_SINCE) })
  act(slip, { id: quit, day: addDays(today, -SLIPPED), slipped: true })

  for (let back = DAYS_BEFORE; back > 0; back--) {
    const day = addDays(today, -back)
    for (const [every, line] of BEFORE) if (back % every === 0) plan(day, line, () => true)
    for (const { id, every } of habits) if (every > 0 && back % every === 0) act(tickHabit, { id, day, done: true })
    act(logMetric, { metric: 'water_ml', value: GLASS * (4 + (back % 3)), day })
    act(logMetric, { metric: 'steps', value: 5000 + ((back * 1370) % 5000), day })
    night(day, h(23, (back % 3) * 20), h(7))
  }
  for (const { name, icon, area, done, open } of PROJECTS) {
    const [added] = act(addProject, { name, icon, area_id: findArea(world.rows, area)?.id ?? null })
    for (const [i, title] of [...done, ...open].entries()) {
      const [step] = act(addStep, { project_id: rowId(added!), title })
      if (i < done.length) act(finishStep, { id: rowId(step!), day: addDays(first, 2 + 4 * i) })
    }
  }

  const isPast = (start: number, length: number) => lifeMinutes(world.rows, start) + length <= nowOf(world)
  const isOver = (item: Item) => item.start_min !== null && isPast(item.start_min, lengthOf(item))
  for (const line of LINES) plan(today, line, isOver)
  for (const { id, isDone, at_min } of habits) if (isDone && (at_min === null || isPast(at_min, 5))) act(tickHabit, { id, done: true })
  for (const title of QUICK) act(addTask, { title })
  for (let glass = 0; glass < 4; glass++) act(logMetric, { metric: 'water_ml', value: GLASS })
  act(logMetric, { metric: 'steps', value: STEPS })
  night(today, h(23, 30), h(7))
  for (const { hoursAgo, pinned, inDays, ...note } of NOTES) {
    const at = new Date(world.now.getTime() - hoursAgo * 3_600_000)
    const id = world.newId()
    changes.push(...saveNote({ ...world, now: at }, { id, ...note, day: inDays === undefined ? null : addDays(today, inDays) }))
    world = { ...world, rows: apply(world.rows, changes.slice(-1)) }
    if (pinned) act(pinNote, { id, pinned })
  }
  return [...changes, ...checkedIn(world)]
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
