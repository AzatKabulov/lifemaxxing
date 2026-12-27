import { nameOfLog, oneLine, pinItem } from './actions.ts'
import { add, set, type Action, type Change, type Tables, type World } from './changes.ts'
import { byPlace, byText, dayStartOf, quickTasksOf, todayOf } from './day.ts'
import { fixedId } from './ids.ts'
import { itemsOn } from './lines.ts'
import { logsOn } from './logged.ts'
import { itemOf } from './repeat.ts'
import type { FocusPreset, FocusSession, Item } from './rows.ts'
import { findMetric } from './start.ts'
import { lifeDay, type Day } from './time.ts'

// Focus rounds: some minutes of work, then a break. A round only stores when it ends. Everything else is worked out
// from the clock, so it can't drift, and a reload, a closed laptop or a second tab doesn't stop it.

const MINUTE = 60_000
export const MOST_FOCUS = { work_min: 600, break_min: 240, name: 40 }

// ---------------------------------------------------------------------------
// The times to pick
// ---------------------------------------------------------------------------
export interface FocusTimes {
  work_min: number
  /** 0: no break after it. */
  break_min: number
}

export const USUAL_FOCUS: FocusTimes = { work_min: 25, break_min: 5 }

const within = (value: number, least: number, most: number, usual: number) =>
  Number.isFinite(value) ? Math.min(most, Math.max(least, Math.round(value))) : usual

/** Lengths the way the database takes them. */
const tidyTimes = ({ work_min, break_min }: FocusTimes): FocusTimes => ({
  work_min: within(work_min, 1, MOST_FOCUS.work_min, USUAL_FOCUS.work_min),
  break_min: within(break_min, 0, MOST_FOCUS.break_min, USUAL_FOCUS.break_min),
})

const findPreset = (rows: Tables, id: string): FocusPreset | undefined => {
  const preset = rows.focus_presets.get(id)
  return preset?.deleted_at ? undefined : preset
}

export const presetsOf = (rows: Tables): FocusPreset[] =>
  [...rows.focus_presets.values()].filter(({ deleted_at }) => !deleted_at).toSorted(byPlace)

/** "25/5", and without a break only "25". */
export const timesWords = ({ work_min, break_min }: FocusTimes): string => (break_min > 0 ? `${work_min}/${break_min}` : `${work_min}`)
/** "Classic 25/5" */
export const presetWords = (preset: FocusTimes & { name: string }): string => `${preset.name} ${timesWords(preset)}`.trim()

export type PresetFields = Partial<FocusTimes & { name: string }>

export const addPreset: Action<FocusTimes & { name?: string }> = (world, { name = '', ...times }) => {
  const last = Math.max(0, ...[...world.rows.focus_presets.values()].map(({ sort }) => sort))
  return [add(world, 'focus_presets', { ...tidyTimes(times), name: oneLine(name, MOST_FOCUS.name), sort: last + 1 })]
}

export const changePreset: Action<PresetFields & { id: string }> = (world, { id, name, ...times }) => {
  const preset = findPreset(world.rows, id)
  if (!preset) return []
  const { work_min, break_min } = preset
  return set('focus_presets', preset, {
    ...tidyTimes({ work_min, break_min, ...times }),
    ...(name !== undefined && { name: oneLine(name, MOST_FOCUS.name) }),
  })
}

export const removePreset: Action<{ id: string }> = (world, { id }) => {
  const preset = findPreset(world.rows, id)
  return preset ? set('focus_presets', preset, { deleted_at: world.now.toISOString() }) : []
}

// ---------------------------------------------------------------------------
// How a round stands
// ---------------------------------------------------------------------------
export interface RoundNow {
  is: 'work' | 'paused' | 'break' | 'over'
  /** How much is left of the work or of the break. (ms) */
  left: number
  /** The same as a part of all of it: 1 at the start, 0 at the end. */
  part: number
}

const OVER: RoundNow = { is: 'over', left: 0, part: 0 }

export function roundAt(round: FocusSession, now: Date): RoundNow {
  const time = now.getTime()
  const end = Date.parse(round.ends_at)
  const stands = (is: RoundNow['is'], until: number, minutes: number): RoundNow => {
    // A clock can be set back.
    const left = Math.min(minutes * MINUTE, Math.max(0, until))
    return { is, left, part: left / (minutes * MINUTE) }
  }
  if (round.stopped_at) return OVER
  if (round.paused_at) return stands('paused', end - Date.parse(round.paused_at), round.work_min)
  if (time < end) return stands('work', end - time, round.work_min)
  const back = end + round.break_min * MINUTE
  return time < back ? stands('break', back - time, round.break_min) : OVER
}

/** "24:59". The last second is 00:01, and 00:00 is the end. */
export function timeLeft(ms: number): string {
  const seconds = Math.ceil(ms / 1000)
  return [Math.floor(seconds / 60), seconds % 60].map((part) => String(part).padStart(2, '0')).join(':')
}

/** The whole minutes of work up to now. */
export function minutesDone({ work_min, ends_at, paused_at, stopped_at }: FocusSession, now: Date): number {
  const until = Date.parse(paused_at ?? stopped_at ?? now.toISOString())
  const left = Math.max(0, Date.parse(ends_at) - until)
  return Math.max(0, Math.floor(work_min - left / MINUTE))
}

const byStart = (a: FocusSession, b: FocusSession) => byText(a.started_at, b.started_at) || byText(a.id, b.id)

const newest = (rounds: Iterable<FocusSession>): FocusSession | undefined => {
  let last: FocusSession | undefined
  for (const round of rounds) if (!round.deleted_at && (!last || byStart(last, round) < 0)) last = round
  return last
}

/** The last one that was started, whether it is over or not. */
export const lastRound = (rows: Tables): FocusSession | undefined => newest(rows.focus_sessions.values())

/** The one that runs, waits, or has its break. */
export const currentRound = ({ rows, now }: Pick<World, 'rows' | 'now'>): FocusSession | undefined =>
  newest([...rows.focus_sessions.values()].filter((round) => roundAt(round, now).is !== 'over'))

/** The times that are picked before anybody picks: the ones of the last round, or else the first. */
export function usualPreset(rows: Tables): FocusPreset | undefined {
  const presets = presetsOf(rows)
  const last = lastRound(rows)
  return presets.find(({ work_min, break_min }) => work_min === last?.work_min && break_min === last.break_min) ?? presets[0]
}

/** What a round can be for: everything of today that is still open, and the quick tasks. */
export function focusTasks(world: World): Item[] {
  const today = todayOf(world)
  return [...itemsOn(world.rows, today).filter(({ status }) => status === 'open'), ...quickTasksOf(world.rows, today)]
}

/** How many rounds of that day have counted something. */
export const roundsOn = (rows: Tables, day: Day): number =>
  logsOn(rows, 'focus_min', day).filter(({ source }) => source === 'timer').length

// ---------------------------------------------------------------------------
// Counting
// ---------------------------------------------------------------------------
const logIds = new Map<string, string>()
/** Working out an id takes a moment, and a year has thousands of rounds. */
function logId(world: World, { id }: FocusSession, again = ''): string {
  const name = `log:focus:${id}${again}`
  const known = logIds.get(name) ?? fixedId(world.userId, name)
  logIds.set(name, known)
  return known
}
const AGAIN = ':again'

const dayOf = (world: World, { started_at }: FocusSession): Day => lifeDay(new Date(started_at), world.timezone, dayStartOf(world.rows))

/**
 * Its line was ticked while it ran, and that has counted the whole length of the line. So the line gives back what the
 * round counts now.
 */
function lessForLine(world: World, round: FocusSession, minutes: number): Change[] {
  const item = world.rows.items.get(round.item_id ?? '')
  if (item?.status !== 'done' || item.deleted_at || !item.done_at || item.done_at <= round.started_at) return []
  const log = world.rows.logs.get(fixedId(world.userId, nameOfLog(item)))
  if (!log || log.deleted_at || log.metric_id !== findMetric(world.rows, 'focus_min')?.id || log.day !== dayOf(world, round)) return []
  return set('logs', log, { value: Math.max(0, log.value - minutes) })
}

/** The log of a round. Its id is always the same, so a second tab or laptop can't count it once more. */
function count(world: World, round: FocusSession, minutes: number, again = ''): Change[] {
  const metric_id = findMetric(world.rows, 'focus_min')?.id
  if (!metric_id || minutes < 1) return []
  const id = logId(world, round, again)
  const log = world.rows.logs.get(id)
  const fields = { metric_id, day: dayOf(world, round), at: round.started_at, value: minutes }
  return [
    ...(log ? set('logs', log, { ...fields, deleted_at: null }) : [add(world, 'logs', { ...fields, id, source: 'timer', source_id: round.id })]),
    ...lessForLine(world, round, minutes),
  ]
}

/** The rounds whose work is over and that nobody has counted yet. What Undo has taken away stays away. */
export function dueRounds(world: World): FocusSession[] {
  const { rows } = world
  const now = world.now.toISOString()
  const isCounted = (round: FocusSession) => {
    const log = rows.logs.get(logId(world, round))
    if (!log) return false
    // It was stopped, and that was taken back. So it ran on, and its end is something of its own.
    return !log.deleted_at || log.value >= round.work_min || rows.logs.has(logId(world, round, AGAIN))
  }
  return [...rows.focus_sessions.values()]
    .filter(({ deleted_at, paused_at, ends_at, stopped_at }) => !deleted_at && !paused_at && ends_at <= now && (!stopped_at || stopped_at >= ends_at))
    .filter((round) => !isCounted(round))
    .toSorted(byStart)
}

/** Counts every round that is over: right at its end, or at the next visit when nobody was there. */
export const countRounds = (world: World): Change[] =>
  dueRounds(world).flatMap((round) => count(world, round, round.work_min, world.rows.logs.has(logId(world, round)) ? AGAIN : ''))

// ---------------------------------------------------------------------------
// What the owner does with it
// ---------------------------------------------------------------------------

/** Ends the round that runs. The whole minutes up to now count. In the break, it ends the break. */
export const stopFocus = (world: World): Change[] => {
  const round = currentRound(world)
  if (!round) return []
  const isBreak = roundAt(round, world.now).is === 'break'
  return [
    ...set('focus_sessions', round, { stopped_at: world.now.toISOString() }),
    ...(isBreak ? [] : count(world, round, minutesDone(round, world.now))),
  ]
}

/** Starts a round. Only one runs at a time, so another one ends here. */
export const startFocus: Action<FocusTimes & { item_id?: string | null }> = (world, { item_id = null, ...lengths }) => {
  const times = tidyTimes(lengths)
  const item = itemOf(world.rows, item_id ?? '')
  return [
    ...stopFocus(world),
    // One day of something that repeats has no row yet, and the round has to point to one.
    ...(item ? pinItem(world, { id: item.id }) : []),
    add(world, 'focus_sessions', {
      ...times,
      item_id: item?.id ?? null,
      started_at: world.now.toISOString(),
      ends_at: new Date(world.now.getTime() + times.work_min * MINUTE).toISOString(),
    }),
  ]
}

/** The phone rings. A break doesn't wait. */
export const pauseFocus = (world: World): Change[] => {
  const round = currentRound(world)
  return round && roundAt(round, world.now).is === 'work' ? set('focus_sessions', round, { paused_at: world.now.toISOString() }) : []
}

export const goOnFocus = (world: World): Change[] => {
  const round = currentRound(world)
  if (!round?.paused_at) return []
  const { left } = roundAt(round, world.now)
  return set('focus_sessions', round, { paused_at: null, ends_at: new Date(world.now.getTime() + left).toISOString() })
}
