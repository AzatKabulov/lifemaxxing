import { changeItem } from './actions.ts'
import type { Action, Tables, World } from './changes.ts'
import { clockTime, dayStartOf, lengthOf, lifeMinutes, profileOf, QUARTER, quickTasksOf, roundDown, roundUp, todayOf } from './day.ts'
import { freeStart, type Line } from './lines.ts'
import { projectsOf } from './projects.ts'
import { itemOf } from './repeat.ts'
import type { Item, Project, Rows } from './rows.ts'
import { addDays, formatDay, MINUTES_PER_DAY, weekOf, type Day, type Weekday } from './time.ts'
import { changeWords, clockWords, lengthWords } from './words.ts'

// The week as a calendar: which blocks a day has, how they share the column, and what it means to move or stretch one.
// All times in here are life minutes: they keep counting after midnight, so 01:00 at night is 25:00.

interface Span {
  from: number
  to: number
}

export interface Share {
  /** Which part of the column it has, from 0. */
  lane: number
  /** In how many parts the column is divided there. */
  lanes: number
}

/** Blocks that overlap stand side by side. Only those that hang together share, the others keep the whole column. */
export function shareColumn(spans: readonly Span[]): Share[] {
  const order = spans.map(({ from, to }, i) => ({ from, to, i })).toSorted((a, b) => a.from - b.from || b.to - a.to || a.i - b.i)
  const shares: Share[] = spans.map(() => ({ lane: 0, lanes: 1 }))
  /** Those that hang together so far, and when each of their lanes gets free. */
  let bundle: number[] = []
  let free: number[] = []
  const close = () => {
    for (const i of bundle) shares[i]!.lanes = free.length
    bundle = []
    free = []
  }
  for (const { from, to, i } of order) {
    if (free.every((end) => end <= from)) close()
    const open = free.findIndex((end) => end <= from)
    const lane = open < 0 ? free.length : open
    free[lane] = to
    shares[i]!.lane = lane
    bundle.push(i)
  }
  close()
  return shares
}

/** What is shorter is drawn this high, or nobody could read its name. (min) */
export const LEAST = 20

/** A line with a time, as it is drawn. */
export interface Block extends Span, Share {
  line: Line
}

const dayEndOf = (rows: Tables): number => dayStartOf(rows) + MINUTES_PER_DAY

/** The lines of a day that have a time. */
export function blocksOn(rows: Tables, lines: readonly Line[]): Block[] {
  const end = dayEndOf(rows)
  const spans = lines.flatMap((line) => {
    if (line.start_min === null) return []
    const from = Math.min(lifeMinutes(rows, line.start_min), end - LEAST)
    return [{ line, from, to: Math.min(end, from + Math.max(LEAST, lengthOf(line))) }]
  })
  return shareColumn(spans).map((share, i) => Object.assign(share, spans[i]!))
}

/** The lines of a day that stand above the hours. */
export const anytimeOn = (lines: readonly Line[]): Line[] => lines.filter(({ start_min }) => start_min === null)

/** The life area of a line: its own, or the one of its project or habit. */
export function areaOf(rows: Tables, { item, habits }: Line): Rows['areas'] | undefined {
  const id = item ? (item.area_id ?? rows.projects.get(item.project_id ?? '')?.area_id) : habits[0]?.area_id
  return rows.areas.get(id ?? '')
}

/** Which lines belong to these areas. Without a choice it is all of them, also those that have none. */
export function areasIn(rows: Tables, keys: readonly string[]): (line: Line) => boolean {
  if (keys.length === 0) return () => true
  return (line) => keys.includes(areaOf(rows, line)?.key ?? '')
}

/** "14 March". */
const dateOf = (day: Day) => formatDay(day).split(', ')[1]!

/** "8 to 14 March", with the year when it is another one. */
export function spanWords(world: World, from: Day, to: Day): string {
  const [year, other] = [from.slice(0, 4), to.slice(0, 4)]
  if (year !== other) return `${dateOf(from)} ${year} to ${dateOf(to)} ${other}`
  const first = from.slice(0, 7) === to.slice(0, 7) ? Number(from.slice(8)) : dateOf(from)
  return `${first} to ${dateOf(to)}${year === todayOf(world).slice(0, 4) ? '' : ` ${year}`}`
}

// ---------------------------------------------------------------------------
// The month, and what has no day
// ---------------------------------------------------------------------------

/** All weeks that have a day of this month, and they are whole. */
export function monthOf(day: Day, weekStart?: Weekday): Day[][] {
  const month = day.slice(0, 7)
  const weeks = [weekOf(`${month}-01`, weekStart)]
  for (;;) {
    const next = addDays(weeks.at(-1)![0]!, 7)
    if (next.slice(0, 7) !== month) return weeks
    weeks.push(weekOf(next, weekStart))
  }
}

/** The first day of the month before or after. */
export const monthBeside = (day: Day, by: 1 | -1): Day =>
  `${addDays(`${day.slice(0, 7)}-${by === 1 ? '28' : '01'}`, by === 1 ? 4 : -1).slice(0, 7)}-01`

/** "March", with the year when it is another one. */
export function monthWords(world: World, day: Day): string {
  const name = dateOf(day).split(' ')[1]!
  return day.slice(0, 4) === todayOf(world).slice(0, 4) ? name : `${name} ${day.slice(0, 4)}`
}

/** What fits. The last place says how many more there are. */
export const shortList = <One>(all: readonly One[], most: number): { shown: readonly One[]; more: number } =>
  all.length <= most ? { shown: all, more: 0 } : { shown: all.slice(0, most - 1), more: all.length - most + 1 }

export interface TrayPart {
  /** Null for quick tasks, which belong to no project. */
  project: Project | null
  items: readonly Item[]
}

/** What is still open and has no day: the quick tasks, and below them the steps of each project. */
export function trayOf(world: World): TrayPart[] {
  const { rows } = world
  const parts: TrayPart[] = [
    { project: null, items: quickTasksOf(rows, todayOf(world)) },
    ...projectsOf(rows).map(({ project, steps }) => ({ project, items: steps.filter(({ status, day }) => status === 'open' && day === null) })),
  ]
  return parts.filter(({ items }) => items.length > 0)
}

// ---------------------------------------------------------------------------
// Moving and stretching
// ---------------------------------------------------------------------------
const nearest = (minutes: number) => Math.round(minutes / QUARTER) * QUARTER
/** So little is no step yet. A block that is only pulled to the side keeps its exact time. */
const isStill = (from: number, to: number) => Math.abs(to - from) <= QUARTER / 2

/** When a block begins that is held at this height of a day, on the clock. */
export function startFrom(rows: Tables, line: Pick<Item, 'start_min' | 'length_min'>, at: number): number {
  const start = line.start_min === null ? null : lifeMinutes(rows, line.start_min)
  if (start !== null && isStill(start, at)) return line.start_min!
  const last = roundDown(dayEndOf(rows) - Math.max(QUARTER, lengthOf(line)), QUARTER)
  return clockTime(Math.max(dayStartOf(rows), Math.min(last, nearest(at))))
}

/** How long a block takes when its lower edge is pulled to this height of the day. */
export function stretchTo(rows: Tables, line: Pick<Item, 'start_min' | 'length_min'>, end: number): number {
  const start = lifeMinutes(rows, line.start_min ?? 0)
  const length = lengthOf(line)
  if (isStill(start + length, end)) return length
  return Math.min(dayEndOf(rows) - start, Math.max(QUARTER, nearest(end) - start))
}

/** A day with a time, a day alone (above the hours), or no day at all (the tray). */
export type WeekPlace = { day: Day; start_min: number | null } | null

/** Only what is still open can be moved, like on Today. Of what repeats it is always the one day. */
const openItem = ({ rows }: World, id: string): Item | undefined => {
  const item = itemOf(rows, id)
  return item?.status === 'open' ? item : undefined
}

export const placeItem: Action<{ id: string; to: WeekPlace }> = (world, { id, to }) => {
  if (!openItem(world, id)) return []
  if (to === null) return changeItem(world, { id, day: null })
  const { day, start_min } = to
  return changeItem(world, start_min === null ? { id, day, start_min, timing: 'anytime' } : { id, day, start_min })
}

/** Its start is given too, so a flexible one that gets too long for its window stays where it is. */
export const stretchItem: Action<{ id: string; length_min: number }> = (world, { id, length_min }) => {
  const item = openItem(world, id)
  return item ? changeItem(world, { id, length_min, start_min: item.start_min }) : []
}

/** For what gets a time without a hand that says which. */
const DAYTIME = { window_from: 9 * 60, window_to: 22 * 60 }

/** This day, at the first time in it that is free. */
export const freePlace = (world: World, item: Item, day: Day): WeekPlace => ({ day, start_min: freeStart(world, day, item, DAYTIME) })

export type WeekStep = 'earlier' | 'later' | 'day before' | 'day after' | 'anytime'

/** Where a block goes with the keys. Nowhere, when it can't go further. */
export function stepPlace(world: World, id: string, step: WeekStep): WeekPlace | undefined {
  const { rows } = world
  const item = openItem(world, id)
  if (!item?.day) return undefined
  const { day, start_min } = item
  if (step === 'anytime') return start_min === null ? undefined : { day, start_min: null }
  if (step === 'day before' || step === 'day after') return { day: addDays(day, step === 'day after' ? 1 : -1), start_min }
  if (start_min === null) return step === 'later' ? freePlace(world, item, day) : undefined
  const start = lifeMinutes(rows, start_min)
  const next = step === 'later' ? roundDown(start, QUARTER) + QUARTER : roundUp(start, QUARTER) - QUARTER
  const fits = step === 'later' ? next + lengthOf(item) <= dayEndOf(rows) : next >= dayStartOf(rows)
  return fits ? { day, start_min: clockTime(next) } : undefined
}

/** How long it takes when the keys pull at its lower edge. */
export function stepLonger(rows: Tables, line: Pick<Item, 'start_min' | 'length_min'>, by: 1 | -1): number {
  const start = lifeMinutes(rows, line.start_min ?? 0)
  const length = lengthOf(line)
  const end = by === 1 ? roundDown(start + length, QUARTER) + QUARTER : roundUp(start + length, QUARTER) - QUARTER
  if (by === 1) return Math.max(length, Math.min(end, dayEndOf(rows)) - start)
  return Math.min(length, Math.max(QUARTER, end - start))
}

/** What a move did, in a few words: "Pilates: Wed to Fri". */
export function placeWords(world: World, before: Item, now: Item): string {
  const { rows } = world
  if (now.day === null) return changeWords(world, before, now)

  const week = weekOf(before.day ?? todayOf(world), profileOf(rows)?.week_start)
  const isNear = week.includes(now.day)
  const dayOf = (day: Day) => (isNear ? formatDay(day, 'short').slice(0, 3) : formatDay(day, 'short'))
  const timeOf = ({ start_min }: Item) => (start_min === null ? 'anytime' : clockWords(rows, start_min))
  const both = (item: Item) => `${dayOf(item.day!)}${item.start_min === null ? ',' : ''} ${timeOf(item)}`

  const words = (): string => {
    if (before.day === null) return both(now)
    if (before.day !== now.day) return before.start_min === now.start_min ? `${dayOf(before.day)} to ${dayOf(now.day!)}` : `${both(before)} to ${both(now)}`
    if (before.start_min !== now.start_min) return `${timeOf(before)} to ${timeOf(now)}`
    return `${lengthWords(lengthOf(before))} to ${lengthWords(lengthOf(now))}`
  }
  return `${now.title}: ${words()}`
}
