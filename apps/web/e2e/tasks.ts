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
  set,
  tickSmallStep,
  type Action,
  type Change,
  type ColorKey,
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
  /** The clock stands still there. */
  at?: string
  /** So many more without a day, called "Task 1" and so on. */
  many?: number
  color?: ColorKey
}

function madeUpTasks(world: World, many: number, color: ColorKey): Change[] {
  const all: Change[] = []
  const act = <Input>(action: Action<Input>, input: Input): string => {
    const changes = action(world, input)
    all.push(...changes)
    world.rows = apply(world.rows, changes)
    return rowId(changes[0]!)
  }
  const task = (title: string, fields: ItemFields = {}) => act(addItem, { title, ...fields })

  act(firstStart, { timezone: 'UTC', color, sound: false, less_motion: false })
  // It is not the first day here, so the morning check-in can come.
  const [profile] = world.rows.profiles.values()
  act((_, created_at: string) => set('profiles', profile!, { created_at }), `${addDays(TODAY, -15)}T08:00:00Z`)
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

/** The made-up server has these tasks before the page is opened for the first time. */
export async function putTasks(page: Page, many = 0, color: ColorKey = 'phthalo'): Promise<void> {
  let next = 0
  const newId = () => `00000000-0000-4000-9000-${String((next += 1)).padStart(12, '0')}`
  let twin = ''
  const keep = { getItem: () => twin || null, setItem: (_: string, text: string) => void (twin = text) }
  const before = new Date(`${TODAY}T06:00:00Z`)
  await makeTwin({ userId: OWNER, now: () => before, keep }).save(
    madeUpTasks({ rows: NO_ROWS, now: before, timezone: 'UTC', userId: OWNER, newId }, many, color),
  )
  await page.addInitScript((text) => {
    if (localStorage.getItem('twin') === null) localStorage.setItem('twin', text)
  }, twin)
}

/** Opens the page with made-up tasks. */
export async function openTasks(page: Page, { path = '/tasks', at = '13:10', many = 0, color }: TaskOptions = {}): Promise<void> {
  await putTasks(page, many, color)
  await page.clock.setFixedTime(new Date(`${TODAY}T${at}:00Z`))
  await page.goto(path)
  if (path.startsWith('/tasks')) await lists(page).waitFor()
}

export const lists = (page: Page) => page.getByRole('region', { name: 'Lists' })
export const pill = (page: Page, name: string) => lists(page).getByRole('radio', { name: new RegExp(`^${name}`) })
export const row = (page: Page, title: string) => lists(page).locator('[data-line]').filter({ hasText: title })
export const planDay = (page: Page, day: string) => page.locator(`[data-plan-day="${day}"]`)

/** What stands in the open list: titles of its parts, and tasks with their small words. A star is a tick. */
export const listed = (page: Page): Promise<string[]> =>
  lists(page)
    .locator('.task-list > li')
    .evaluateAll((all) =>
      all
        .map((one) => ({ one, top: Number.parseFloat((one as HTMLElement).style.translate.split(' ')[1]!) }))
        .toSorted((a, b) => a.top - b.top)
        .map(({ one }) => (one as HTMLElement).innerText.replaceAll('\n', ', ') + (one.querySelector('[aria-checked="true"]') ? ' *' : '')),
    )
