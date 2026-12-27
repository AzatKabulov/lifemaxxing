import { changeItem, hideItem, removeItem, tidyItem, type ItemFields, type RepeatingFields } from './actions.ts'
import { add, apply, same, set, type Action, type Change, type World } from './changes.ts'
import { byText, todayOf } from './day.ts'
import {
  fallsOn,
  fieldsOfVersions,
  firstDayOf,
  isSeries,
  itemOf,
  nextDays,
  occurrenceId,
  occurrenceOf,
  ownDaysOf,
  readRepeat,
  SHARED,
  sharedOn,
  versionsFrom,
  versionsOf,
  type Repeat,
  type Shared,
  type Version,
} from './repeat.ts'
import type { Item } from './rows.ts'
import { addDays, type Day } from './time.ts'

// Changing something that repeats from one day on. `changeItem`, `finishItem` and `removeItem` are about one day only.
// Nothing here ever changes a day that is over.

interface Here {
  series: Item
  /** The day that is meant, and the first one that changes. */
  day: Day
  from: Day
}

/** Where to begin: at one day of it, or today when the row with the rule is meant. */
function hereOf(world: World, id: string): Here | null {
  const today = todayOf(world)
  const item = itemOf(world.rows, id)
  if (item && isSeries(item)) return { series: item, day: today, from: today }
  const one = item && occurrenceOf(world.rows, id)
  return one ? { ...one, from: one.day > today ? one.day : today } : null
}

/** These always fit together, so they change together. */
const TIME: readonly (keyof Shared)[] = ['timing', 'start_min', 'window_from', 'window_to']

/** Only what is different from before. */
function differenceOf(before: Shared, fields: Partial<Item>): Partial<Shared> {
  const names = SHARED.filter((name) => name in fields && !same(before[name], fields[name]))
  const all = names.some((name) => TIME.includes(name)) ? [...new Set([...names, ...TIME])] : names
  return Object.fromEntries(all.map((name) => [name, name in fields ? fields[name] : before[name]]))
}

/** Open rows of single days from there on. One that was moved to a day that is over, or put off without a day, stays as it is. */
const openDaysFrom = (world: World, { series, from }: Here) =>
  ownDaysOf(world.rows, series).filter(
    ({ item, day }) => day >= from && item.status === 'open' && item.day !== null && item.day >= todayOf(world),
  )

/**
 * Days that are different already and still open. Each one follows in everything in which it was like the rule, so a
 * day that was moved keeps its time and still gets the new name. One that the new rule doesn't have any more goes away.
 */
function follow(world: World, here: Here, next: Item, change: Partial<Shared>, isNewRule: boolean): Change[] {
  const { series } = here
  return openDaysFrom(world, here).flatMap(({ item, day }) => {
    if (isNewRule && !fallsOn(next, day)) return hideItem(world, item)
    const before = sharedOn(series, day)
    if (!before) return []
    const isLike = (names: readonly (keyof Shared)[]) => names.every((name) => same(item[name], before[name]))
    const fields = Object.entries(change).filter(([name]) => {
      const key = name as keyof Shared
      return isLike(TIME.includes(key) ? TIME : [key])
    })
    return set('items', item, Object.fromEntries(fields))
  })
}

/** A new rule from a day on. With the same rhythm, the weeks and months go on being counted from where they began. */
function withRule(versions: readonly Version[], from: Day, repeat: Repeat, shared: (old: Shared) => Shared): Version[] {
  const changed = versionsFrom(versions, from, (version) => version)
  const past = changed.filter(({ before }) => before !== null && before <= from)
  const old = changed.find(({ before }) => before === null || before > from)!
  const rule = readRepeat(repeat, from)!
  const day = rule.every === old.rule.every && rule.step === old.rule.step ? old.day : firstDayOf(rule, from)
  return [...past, { before: null, day, rule, shared: shared(old.shared) }]
}

/** Without any day after this one. Empty when none is left. */
function endedOn(versions: readonly Version[], last: Day): Version[] {
  const after = addDays(last, 1)
  const left = versionsFrom(versions, after, (version) => version).filter(({ before }) => before !== null && before <= after)
  const end = left.pop()
  if (!end) return []
  // Another version came after it, which is gone now. It doesn't take over the days of that one.
  const until = [end.rule.until ?? last, addDays(end.before!, -1)].toSorted(byText)[0]!
  return [...left, { ...end, before: null, rule: { ...end.rule, until } }]
}

const save = (world: World, series: Item, versions: readonly Version[]): Change[] =>
  set('items', series, versions.length > 0 ? fieldsOfVersions(versions) : { deleted_at: world.now.toISOString() })

/** Something to do begins to repeat. It stays what it is, also when it is done, and is the first day of the new rule. */
function begin(world: World, item: Item, repeat: Repeat): Change[] {
  const { day, created_at } = item
  const rule = day === null || item.parent_id ? null : readRepeat(repeat, day)
  if (!rule || day === null) return []
  const id = occurrenceId(item.id, day)
  const shared = Object.fromEntries(SHARED.map((name) => [name, item[name]])) as unknown as Shared
  const today = todayOf(world)
  const start = { ...item, id, day: firstDayOf(rule, day), repeat: rule }
  // Days that are over stay without it, but the rhythm is counted from its own day.
  const [first] = nextDays(start, day > today ? day : today, 1)
  if (!first) return []
  const fields = { ...shared, day: first, repeat: rule, status: 'open', done_at: null, deleted_at: null } as const
  const old = world.rows.items.get(id)
  return old ? set('items', old, fields) : [add(world, 'items', { ...fields, id, created_at })]
}

/**
 * Changes this day and all that come after it. With `repeat` something begins to repeat or gets another rule, and with
 * null it ends after this day. The days that something repeats on are said by its rule, so `day` only counts for
 * something that doesn't repeat yet.
 */
export const changeFromHere: Action<RepeatingFields & { id: string }> = (world, { id, repeat, day, ...fields }) => {
  const here = hereOf(world, id)
  if (!here) {
    const item = itemOf(world.rows, id)
    if (!item) return []
    const goal: ItemFields = day === undefined ? (repeat && item.day === null ? { day: todayOf(world) } : {}) : { day }
    const changes = changeItem(world, { id, ...fields, ...goal })
    const next = { ...world, rows: apply(world.rows, changes) }
    return repeat ? [...changes, ...begin(next, itemOf(next.rows, id)!, repeat)] : changes
  }

  const { series, from } = here
  const versions = versionsOf(series)
  const now = versionsFrom(versions, from, (version) => version).find(({ before }) => before === null || before > from)!
  const sample: Item = { ...series, ...now.shared, day: from, repeat: null }
  const change = differenceOf(now.shared, tidyItem(world, sample, fields))
  const changed = (old: Shared): Shared => ({ ...old, ...change })

  let next = repeat
    ? withRule(versions, from, repeat, changed)
    : versionsFrom(versions, from, (version) => ({ ...version, shared: changed(version.shared) }))
  if (repeat === null) next = endedOn(next, here.day >= from ? here.day : addDays(from, -1))

  const saved = save(world, series, next)
  const after = { ...world, rows: apply(world.rows, saved) }
  const row = after.rows.items.get(series.id)!
  const own = world.rows.items.get(id)
  // The day itself was meant, so it changes in any case, also when it was different before.
  const itself = own && own.id !== series.id && !own.deleted_at && here.day >= from ? changeItem(world, { id, ...fields }) : []
  const rest = apply(world.rows, itself)
  return [...itself, ...saved, ...follow({ ...world, rows: rest }, here, row, change, repeat !== undefined)]
}

/** Takes away this day and all that come after it. What was done before stays. */
export const removeFromHere: Action<{ id: string }> = (world, { id }) => {
  const here = hereOf(world, id)
  if (!here) return removeItem(world, { id })
  const { series, day, from } = here
  const own = world.rows.items.get(id)
  const isRow = own !== undefined && own.id !== series.id && !own.deleted_at
  return [
    // A day in the past needs a note that it was taken out. From here on the rule itself ends.
    ...(day < from ? removeItem(world, { id }) : isRow ? hideItem(world, own) : []),
    ...openDaysFrom(world, here).flatMap(({ item }) => (item.id === id ? [] : hideItem(world, item))),
    ...save(world, series, endedOn(versionsOf(series), addDays(from, -1))),
  ]
}
