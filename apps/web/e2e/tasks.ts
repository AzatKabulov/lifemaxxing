import {
  addDays,
  addItem,
  addProject,
  addSmallStep,
  addStep,
  apply,
  changeProject,
  finishItem,
  finishStep,
  firstStart,
  NO_ROWS,
  rowId,
  tickSmallStep,
  type Action,
  type Change,
  type ItemFields,
  type World,
} from '@lifemaxxing/core'
import { makeTwin } from '@lifemaxxing/data/twin'
import type { Page } from '@playwright/test'

// A planner that only has tasks and projects. It is Friday, 10 September, ten past one, as in all browser tests.

const TODAY = '2027-09-10'
const OWNER = '00000000-0000-4000-8000-000000000001'
const h = (hours: number, minutes = 0) => hours * 60 + minutes

interface TaskOptions {
  path?: string
  /** So many more without a day, called "Task 1" and so on. */
  many?: number
}

function madeUpTasks(world: World, many: number): Change[] {
  const all: Change[] = []
  const act = <Input>(action: Action<Input>, input: Input): string => {
    const changes = action(world, input)
    all.push(...changes)
    world.rows = apply(world.rows, changes)
    return rowId(changes[0]!)
  }
  const task = (title: string, fields: ItemFields = {}) => act(addItem, { title, ...fields })

  act(firstStart, { timezone: 'UTC' })
  task('Buy milk')
  task('Water the plants', { length_min: 10 })
  const photos = task('Sort the photos')
  for (const [i, title] of ['Copy them from the phone', 'Delete the blurry ones', 'Make an album'].entries()) {
    const id = act(addSmallStep, { parent_id: photos, title })
    if (i === 0) act(tickSmallStep, { id, done: true })
  }

  task('Return the library books', { due_day: addDays(TODAY, -1) })
  act(finishItem, { id: task('Deep work', { day: TODAY, start_min: h(9), length_min: 90 }) })
  task('Gym', { day: TODAY, start_min: h(14), length_min: 60 })
  task('Fix the bike', { day: addDays(TODAY, -2) })
  task('Dentist', { day: addDays(TODAY, 3), start_min: h(10), length_min: 30 })
  task('Send the tax form', { due_day: addDays(TODAY, 4) })

  const kitchen = act(addProject, { name: 'Paint the kitchen', icon: 'hammer' })
  for (const [i, title] of ['Pick a color', 'Buy the paint', 'Cover the floor', 'Paint the walls', 'Clean up'].entries()) {
    const id = act(addStep, { project_id: kitchen, title })
    if (i < 2) act(finishStep, { id, day: addDays(TODAY, -3 + i) })
  }
  const guitar = act(addProject, { name: 'Learn the guitar', icon: 'music' })
  for (const title of ['Tune it', 'Learn three chords']) act(addStep, { project_id: guitar, title })
  const garden = act(addProject, { name: 'Plan the garden', icon: 'sprout' })
  act(changeProject, { id: garden, status: 'paused' })
  for (let i = 1; i <= many; i += 1) task(`Task ${i}`)
  return all
}

/** Opens the page with made-up tasks. */
export async function openTasks(page: Page, { path = '/tasks', many = 0 }: TaskOptions = {}): Promise<void> {
  const now = new Date(`${TODAY}T13:10:00Z`)
  let next = 0
  const newId = () => `00000000-0000-4000-9000-${String((next += 1)).padStart(12, '0')}`
  let twin = ''
  const keep = { getItem: () => twin || null, setItem: (_: string, text: string) => void (twin = text) }
  const before = new Date(`${TODAY}T08:00:00Z`)
  await makeTwin({ userId: OWNER, now: () => before, keep }).save(
    madeUpTasks({ rows: NO_ROWS, now: before, timezone: 'UTC', userId: OWNER, newId }, many),
  )
  await page.clock.setFixedTime(now)
  await page.addInitScript((text) => {
    if (localStorage.getItem('twin') === null) localStorage.setItem('twin', text)
  }, twin)
  await page.goto(path)
  await page.getByRole('region', { name: 'Lists' }).waitFor()
}
