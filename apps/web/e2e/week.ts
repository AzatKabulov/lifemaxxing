import {
  addHabit,
  addItem,
  addProject,
  addStep,
  addTask,
  apply,
  finishItem,
  findArea,
  firstStart,
  NO_ROWS,
  rowId,
  TABLES,
  usualOf,
  type Action,
  type AreaKey,
  type ColorKey,
  type ItemFields,
  type World,
} from '@lifemaxxxing/core'
import type { Page } from '@playwright/test'

// A made-up week with 30 blocks, around the Friday of `openDay`.

const h = (hours: number, minutes = 0) => hours * 60 + minutes

type Plan = [start: number | null, length: number | null, title: string, area?: AreaKey, more?: Partial<ItemFields>]

/** Monday to Sunday, 6 to 12 September 2027. */
const PLANS: Plan[][] = [
  [
    [h(9), 90, 'Deep work', 'work'],
    [h(11), 45, 'Team call', 'work'],
    [h(12, 30), 30, 'Walk', 'body'],
    [h(18), 60, 'Pilates', 'body'],
    [h(19, 30), 45, 'Cook dinner', 'home'],
  ],
  [
    [h(9), 120, 'Deep work', 'work'],
    [h(13), 60, 'Lunch with a friend', 'love'],
    [h(15), 90, 'Write the report', 'work'],
    [h(20), 60, 'Guitar', 'joy'],
  ],
  [
    [h(8), 60, 'Swim', 'body'],
    [h(9, 30), 90, 'Deep work', 'work'],
    [h(14), 60, 'Dentist', 'body'],
    [h(14, 30), 90, 'Workshop', 'growth'],
    [h(18), 60, 'Pilates', 'body'],
  ],
  [
    [h(9), 120, 'Deep work', 'work'],
    [h(12, 30), 30, 'Walk', 'body'],
    [h(16), 60, 'Plan the trip', 'joy'],
    [null, null, 'Water the plants', 'home'],
  ],
  [
    [h(9), 90, 'Deep work', 'work'],
    [h(14), 60, 'Gym', 'body', { timing: 'flexible', window_from: h(12), window_to: h(18) }],
    [h(16, 30), 20, 'Call Mum', 'love'],
    [h(17), 45, 'Tidy up', 'home'],
    [h(20), 120, 'Film night', 'joy'],
    [null, null, 'Read 20 pages', 'mind'],
  ],
  [
    [h(10), 90, 'Market', 'home'],
    [h(12), 60, 'Lunch', 'love'],
    [h(12, 30), 45, 'Pick up a parcel', 'home'],
    [h(15), 180, 'Bike ride', 'body'],
    [h(21), 150, 'Party', 'joy'],
  ],
  [
    [h(11), 60, 'Brunch', 'love'],
    [h(14), 90, 'Read in the park', 'mind'],
    [h(18), 45, 'Plan the week', 'growth'],
    [null, null, 'Change the sheets', 'home'],
  ],
]
const TASKS = ['Buy milk', 'Book a haircut', 'Return the books']
const STEPS = ['Play one easy song', 'Learn a fourth chord']

/** The rows of that week, as the made-up server keeps them. */
export function weekRows(color: ColorKey = 'phthalo'): string {
  let count = 0
  const world: World = {
    rows: NO_ROWS,
    now: new Date('2027-09-10T13:10:00Z'),
    timezone: 'UTC',
    userId: '00000000-0000-4000-8000-000000000001',
    newId: () => `00000000-0000-4000-9000-${String((count += 1)).padStart(12, '0')}`,
  }
  const act = <Input>(action: Action<Input>, input: Input): string => {
    const changes = action(world, input)
    world.rows = apply(world.rows, changes)
    return changes[0] ? rowId(changes[0]) : ''
  }
  const areaId = (area?: AreaKey) => (area && findArea(world.rows, area)?.id) ?? null

  act(firstStart, { timezone: 'UTC', color, sound: false, less_motion: false })
  act(addHabit, { name: 'Vitamin D', card: 'supplements', at_min: h(7, 30), day: '2027-08-01' })
  act(addHabit, { name: 'Omega-3', card: 'supplements', at_min: h(7, 30), day: '2027-08-01' })
  for (const [i, plans] of PLANS.entries()) {
    const day = `2027-09-${String(6 + i).padStart(2, '0')}`
    for (const [start_min, length_min, title, area, more] of plans) {
      const usual = usualOf(world.rows, title)
      const id = act(addItem, { ...usual, title, day, start_min, length_min, area_id: areaId(area), ...more })
      if (i < 4 || (i === 4 && start_min === h(9))) act(finishItem, { id })
    }
  }
  for (const title of TASKS) act(addTask, { title })
  const project = act(addProject, { name: 'Learn the guitar', icon: 'music', area_id: areaId('joy') })
  for (const title of STEPS) act(addStep, { project_id: project, title })

  const updated_at = '2027-09-10T13:09:00.000001+00:00'
  const rows = Object.fromEntries(TABLES.map((table) => [table, [...world.rows[table].values()].map((row) => Object.assign({}, row, { updated_at }))]))
  return JSON.stringify({ clock: Date.parse(updated_at) * 1000, rows })
}

interface Opening {
  at?: string
  path?: string
  color?: ColorKey
}

/** Opens My week with the made-up week. The clock stands still on Friday, ten past one. */
export async function openWeek(page: Page, { at = '13:10', path = '/week', color }: Opening = {}) {
  await page.clock.setFixedTime(new Date(`2027-09-10T${at}:00Z`))
  await page.addInitScript((twin) => {
    if (localStorage.getItem('twin') === null) localStorage.setItem('twin', twin)
  }, weekRows(color))
  await page.goto(path)
  await page.getByRole('region', { name: path.includes('month') ? 'Month' : 'Week', exact: true }).waitFor()
}

/** Something in the tray. */
export const loose = (page: Page, title: string) =>
  page.getByRole('region', { name: 'Without a day' }).getByRole('button', { name: new RegExp(`^${title}`) })
export const hours = (page: Page) => page.getByRole('region', { name: 'Hours' })
/** One of the seven columns: "Friday, 10 September". */
export const column = (page: Page, day: string) => page.getByRole('group', { name: day, exact: true })
/** A block of the week, or something above the hours. The same name can stand on several days, then the first one is meant. */
export const block = (page: Page, title: string, day?: string) =>
  (day ? page.locator(`[data-block^="${day}/"]`) : page.locator('[data-block]')).and(page.getByRole('button', { name: new RegExp(`^${title},`) })).first()
