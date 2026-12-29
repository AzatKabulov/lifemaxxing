import {
  addDays,
  addItem,
  apply,
  finishCheckIn,
  momentOf,
  profileOf,
  saveFeeling,
  sealDays,
  set,
  setBigThings,
  todayOf,
  type Change,
  type World,
} from '@lifemaxxxing/core'

// The check-ins of the made-up planner: two weeks that are sealed, and a morning that was finished at ten past seven.

/** A test can have a morning that was not begun yet. Else the check-in would open by itself and cover the page. */
const FRESH = 'twin-fresh-morning'
const STARTED = 15
const TEN_PAST_SEVEN = 7 * 60 + 10
const BIG = ['Deep work', 'Gym', 'Call Mum']

export function checkedIn(start: World): Change[] {
  const changes: Change[] = []
  let world = start
  const act = (make: (now: World) => Change[]) => {
    const next = make(world)
    changes.push(...next)
    world = { ...world, rows: apply(world.rows, next) }
  }
  const today = todayOf(world)
  const daysAgo = (days: number) => momentOf(addDays(today, -days), TEN_PAST_SEVEN, world.timezone).toISOString()

  act(({ rows }) => set('profiles', profileOf(rows)!, { created_at: daysAgo(STARTED) }))
  act((now) => addItem(now, { title: 'Send the parcel', day: addDays(today, -1) }))
  act(sealDays)
  if (localStorage.getItem(FRESH) !== null) return changes

  const ids = BIG.map((title) => [...world.rows.items.values()].find((item) => item.title === title && item.day === today)!.id)
  act((now) => saveFeeling(now, { metric: 'energy', which: 'morning', day: today, value: 3 }))
  act((now) => saveFeeling(now, { metric: 'mood', which: 'morning', day: today, value: 4 }))
  act((now) => setBigThings(now, { day: today, ids }))
  act((now) => finishCheckIn({ ...now, now: new Date(daysAgo(0)) }, { which: 'morning', day: today }))
  return changes
}
