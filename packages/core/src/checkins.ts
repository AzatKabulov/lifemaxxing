import { addItem, changeItem, cut, pinItem } from './actions.ts'
import { apply, rowId, set, type Action, type Change, type Tables, type World } from './changes.ts'
import { dayStartOf, isStep, lengthOf, lifeMinutes, nowOf, profileOf, quickTasksOf, todayOf, windowOf } from './day.ts'
import { changeDay, changeNote, dayRowOf, noteId, type CheckIn } from './days.ts'
import { dueTasksOf } from './due.ts'
import { usualOf } from './known.ts'
import { freeStart, itemsOn } from './lines.ts'
import { projectsOf } from './projects.ts'
import { fallsOn, itemOf, occurrenceId, occurrenceOf } from './repeat.ts'
import type { Item, Rows } from './rows.ts'
import { sealDay } from './sealing.ts'
import { addDays, lifeDay, type Day } from './time.ts'
import { understand } from './typing.ts'

// The two check-ins. Every step can be skipped, and everything that is answered is saved at once.

// ---------------------------------------------------------------------------
// When they are there
// ---------------------------------------------------------------------------
/** `opens`: nobody has seen it today. `waits`: begun or put off, and it can be gone on with. */
export type Stand = 'opens' | 'waits' | 'done' | 'hidden'

const isFinished = (row: Rows['days'] | undefined, which: CheckIn): boolean =>
  row !== undefined && row[`${which}_at`] !== null && !row[`${which}_skipped`]

/** How it is with a check-in right now. The morning goes until the evening time, and the evening until the day is over. */
export function standOf(world: World, which: CheckIn): Stand {
  const { rows, timezone } = world
  const profile = profileOf(rows)
  if (!profile) return 'hidden'
  const today = todayOf(world)
  const row = dayRowOf(rows, today)
  const isEvening = nowOf(world) >= lifeMinutes(rows, profile.evening_at)
  if (isEvening !== (which === 'evening')) return 'hidden'
  if (isFinished(row, which)) return 'done'
  // On the very first day there is nothing to look back on, and the planner itself comes first.
  const isFirst = which === 'morning' && lifeDay(new Date(profile.created_at), timezone, dayStartOf(rows)) === today
  return isFirst || row?.[`${which}_at`] ? 'waits' : 'opens'
}

export interface Which {
  which: CheckIn
  /** The day it was opened on. It stays the same when the clock goes past four in the middle of it. */
  day: Day
}

/** From now on it doesn't open by itself any more. As long as it isn't finished it counts as skipped. */
export const beginCheckIn: Action<Which> = (world, { which, day }) =>
  day > todayOf(world) || dayRowOf(world.rows, day)?.[`${which}_at`]
    ? []
    : changeDay(world, day, { [`${which}_at`]: world.now.toISOString(), [`${which}_skipped`]: true })

/** The end of it. The evening seals the day in the same step. */
export const finishCheckIn: Action<Which> = (world, { which, day }) => {
  if (day > todayOf(world)) return []
  const ended = isFinished(dayRowOf(world.rows, day), which)
    ? []
    : changeDay(world, day, { [`${which}_at`]: world.now.toISOString(), [`${which}_skipped`]: false })
  return which === 'evening' ? [...ended, ...sealDay({ ...world, rows: apply(world.rows, ended) }, { day })] : ended
}

const LONGEST_TEXT = 2000

export const saveGoodThing: Action<{ day: Day; text: string }> = (world, { day, text }) =>
  day > todayOf(world) ? [] : changeDay(world, day, { good_thing: cut(text.trim(), LONGEST_TEXT) })

// ---------------------------------------------------------------------------
// Leftovers
// ---------------------------------------------------------------------------
const FARTHEST = 7

/**
 * What is still open, the newest day first. It goes back to the last check-in that was finished, because everything
 * before that was asked already. In the evening what is still to come today is no leftover. Neither is something that
 * repeats and comes again on the day it would go to, or it would stand there twice.
 */
export function leftoversOf(world: World, { which, day }: Which): Item[] {
  const { rows } = world
  const [isEvening, isToday, now] = [which === 'evening', day === todayOf(world), nowOf(world)]
  const goal = isEvening ? addDays(day, 1) : day
  const comesAgain = ({ id }: Item) => {
    const series = occurrenceOf(rows, id)?.series
    return series !== undefined && fallsOn(series, goal)
  }
  const isOver = (item: Item) => !isToday || item.start_min === null || lifeMinutes(rows, item.start_min) + lengthOf(item) <= now

  const open: Item[] = []
  for (let ago = isEvening ? 0 : 1; ago <= FARTHEST; ago++) {
    const at = addDays(day, -ago)
    open.push(...itemsOn(rows, at).filter((item) => item.status === 'open' && (ago > 0 || isOver(item)) && !comesAgain(item)))
    const row = dayRowOf(rows, at)
    if (isFinished(row, 'morning') || (ago > 0 && isFinished(row, 'evening'))) break
  }
  return open
}

export type LeftoverPlace = { day: Day } | 'later' | 'drop'

export interface Placed {
  id: string
  /** The day it is left over from. */
  day: Day
  to: LeftoverPlace
}

/** The time it gets on another day. A time that has passed by then would be missed from the start, so it gets none. */
function timeOn(world: World, item: Item, day: Day): Pick<Item, 'timing' | 'start_min'> {
  const window = item.timing === 'flexible' ? windowOf(world.rows, item) : null
  const start_min = window ? freeStart(world, day, item, window) : item.start_min
  const isPast = start_min !== null && day === todayOf(world) && lifeMinutes(world.rows, start_min) < nowOf(world)
  return start_min === null || isPast ? { timing: 'anytime', start_min: null } : { timing: item.timing, start_min }
}

function placeLeftover(world: World, { id, day, to }: Placed): Change[] {
  const { rows } = world
  const pinned = pinItem(world, { id })
  if (pinned.length > 0) return [...pinned, ...placeLeftover({ ...world, rows: apply(rows, pinned) }, { id, day, to })]
  const item = rows.items.get(id)
  const note = rows.item_days.get(noteId(world, id, day))
  const isAway = item?.day !== day
  if (!item || item.deleted_at || (isAway ? note?.status !== 'skipped' || item.status !== 'open' : item.status === 'done')) return []

  // Whatever was answered before, it begins again with the time that it had on its old day.
  const start_min = isAway ? note!.start_min : item.start_min
  const plain: Item['timing'] = start_min === null ? 'anytime' : 'fixed'
  const timing = item.timing === 'flexible' ? item.timing : plain
  const goal = to === 'later' ? null : to === 'drop' ? day : to.day

  const isPutOff = goal === null && !isStep(rows, item)
  const state = set('items', item, {
    status: to === 'drop' ? 'dropped' : 'open',
    snoozed_until: isPutOff ? addDays(todayOf(world), 1) : null,
  })
  const next = { ...world, rows: apply(rows, state) }
  const time = goal === null || goal === day ? { timing, start_min } : timeOn(next, { ...item, timing, start_min }, goal)
  return [
    ...state,
    ...changeItem(next, { id, day: goal, ...time }),
    ...(goal === day
      ? changeNote(world, id, day, { status: 'open', moved_to: null, start_min: null, length_min: null })
      : changeNote(world, id, day, { status: 'skipped', moved_to: goal, start_min, length_min: item.length_min })),
  ]
}

/** Runs one after the other, each with what the ones before it did. */
const inTurn = <Kind>(world: World, all: readonly Kind[], act: (now: World, one: Kind) => Change[]): Change[] => {
  const changes: Change[] = []
  for (const one of all) changes.push(...act({ ...world, rows: apply(world.rows, changes) }, one))
  return changes
}

/** Answers what happens with leftovers, all in one step. The day they come from keeps its score. */
export const placeLeftovers: Action<readonly Placed[]> = (world, places) => inTurn(world, places, placeLeftover)

// ---------------------------------------------------------------------------
// 3 big things
// ---------------------------------------------------------------------------
export const MOST_BIG = 3
const MOST_IDEAS = 6

const isWanted = (item: Item | undefined): item is Item => item !== undefined && !item.deleted_at && item.status !== 'dropped'

export const bigThingsOf = (rows: Tables, day: Day): Item[] =>
  (dayRowOf(rows, day)?.top3 ?? []).map((id) => itemOf(rows, id)).filter(isWanted)

/** The big things of a day in this order. They are for that day, so they go onto its list. */
export const setBigThings: Action<{ day: Day; ids: readonly string[] }> = (world, { day, ids }) => {
  const picks = [...new Set(ids)].filter((id) => isWanted(itemOf(world.rows, id))).slice(0, MOST_BIG)
  const moved = inTurn(world, picks, (now, id) => {
    const item = itemOf(now.rows, id)!
    if (item.day === day || item.status === 'done') return pinItem(now, { id })
    return item.day && item.day < day ? placeLeftover(now, { id, day: item.day, to: { day } }) : changeItem(now, { id, day })
  })
  return [...moved, ...changeDay(world, day, { top3: picks })]
}

/** What the text box makes of it, but only if that is one new line on this day. Otherwise the words are the title. */
function newLine(world: World, day: Day, text: string): Change[] {
  const { changes } = understand(world, { text, day })
  const [change] = changes
  const isOne = changes.length === 1 && change?.op === 'add' && change.table === 'items'
  if (isOne && change.row.day === day && change.row.status === 'open') return changes
  // "Report by Friday" only says until when. As a big thing it is for this day.
  if (isOne && change.row.due_day && !change.row.day) return addItem(world, { ...change.row, day, repeat: null })
  return addItem(world, { ...usualOf(world.rows, text), title: text, day })
}

/** A big thing that wasn't planned yet. When there is no free place, it is a line of the day like any other. */
export const addBigThing: Action<{ day: Day; text: string }> = (world, { day, text }) => {
  const there = bigThingsOf(world.rows, day).map(({ id }) => id)
  const [line, ...rest] = text.trim() ? newLine(world, day, text) : []
  if (line?.op !== 'add') return []
  const here = { ...world, rows: apply(world.rows, [line, ...rest]) }
  // Of something that repeats only this one day is a big thing, and a day needs a row of its own for that.
  const id = here.rows.items.get(rowId(line))?.repeat ? occurrenceId(rowId(line), day) : rowId(line)
  const big = there.length < MOST_BIG ? [...pinItem(here, { id }), ...changeDay(world, day, { top3: [...there, id] })] : []
  return [line, ...rest, ...big]
}

/** What could be a big thing: what is due, what is left over, the longest of the day, then projects and quick tasks. */
export function bigThingIdeas(world: World, day: Day): Item[] {
  const { rows } = world
  const lines = itemsOn(rows, day)
  const movedHere = new Set([...rows.item_days.values()].filter(({ moved_to }) => moved_to === day).map(({ item_id }) => item_id))
  const ideas = [
    ...dueTasksOf(rows, day),
    ...lines.filter(({ id }) => movedHere.has(id)),
    ...leftoversOf(world, { which: 'morning', day }),
    ...lines.toSorted((a, b) => lengthOf(b) - lengthOf(a)),
    ...projectsOf(rows).flatMap(({ next }) => next.slice(0, 1)),
    ...quickTasksOf(rows, day),
  ]
  const picked = new Set(bigThingsOf(rows, day).map(({ id }) => id))
  return [...new Set(ideas)].filter((item) => item.status === 'open' && !item.deleted_at && !picked.has(item.id)).slice(0, MOST_IDEAS)
}
