import { changeProfile, oneLine } from './actions.ts'
import { set, type Action } from './changes.ts'
import { dayStartOf } from './day.ts'
import { isSeries } from './repeat.ts'
import { addDays, lifeDay, minutesOfDay, type Day } from './time.ts'

export const LONGEST_NAME = 80
/** A day starts between midnight and noon. */
export const LATEST_DAY_START = 12 * 60

export const changeName: Action<{ name: string }> = (world, { name }) => changeProfile(world, { name: oneLine(name, LONGEST_NAME) })

/**
 * When a new day starts. Logs and everything that is over carry their day, so nothing old moves. An open line that is
 * still to come keeps its moment: "Flight at 04:30" is on the same morning as before, also when that now belongs to
 * the day before.
 */
export const changeDayStart: Action<{ day_start: number }> = (world, { day_start }) => {
  const old = dayStartOf(world.rows)
  if (!Number.isInteger(day_start) || day_start < 0 || day_start > LATEST_DAY_START || day_start === old) return []
  /** The day on the calendar, where every day starts at midnight. */
  const date = lifeDay(world.now, world.timezone, 0)
  const clock = minutesOfDay(world.now, world.timezone)
  const isAhead = (day: Day, minutes: number) => day > date || (day === date && minutes >= clock)

  const moved = [...world.rows.items.values()].flatMap((item) => {
    if (item.day === null || item.start_min === null || item.status !== 'open' || item.deleted_at || isSeries(item)) return []
    const real = item.start_min < old ? addDays(item.day, 1) : item.day
    if (!isAhead(real, item.start_min)) return []
    return set('items', item, { day: item.start_min < day_start ? addDays(real, -1) : real })
  })
  return [...changeProfile(world, { day_start }), ...moved]
}
