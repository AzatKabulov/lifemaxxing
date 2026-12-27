import type { Tables, World } from './changes.ts'
import { byText, todayOf } from './day.ts'
import { habitsOf, type Habit } from './habits.ts'
import { nextOpenOf, occurrenceOf, ownDaysOf, repeatOf, seriesIn } from './repeat.ts'
import type { Item, Project } from './rows.ts'
import { daysBetween, type Day } from './time.ts'
import { readDays, type Typed } from './when.ts'
import { clockWords, dayWords, repeatWords } from './words.ts'

// Finding something by a few letters: the box that Ctrl+K opens.

const MOST = 6

/** "Café" is found with "cafe". */
const plain = (text: string) => text.normalize('NFD').replaceAll(/\p{M}/gu, '').toLowerCase()
const wordsOf = (text: string) => plain(text).split(/[^\p{L}\p{N}]+/u).filter(Boolean)

/** 3 for the same words, 2 when it begins with them, 1 when every typed word begins one of its words. Else null. */
export function howWell(title: string, text: string): 1 | 2 | 3 | null {
  const [typed, words] = [wordsOf(text), wordsOf(title)]
  if (typed.length === 0 || !typed.every((one) => words.some((word) => word.startsWith(one)))) return null
  const [short, long] = [typed.join(' '), words.join(' ')]
  return short === long ? 3 : long.startsWith(short) ? 2 : 1
}

/** Those that fit, the best ones first. `order` decides between two that fit as well as each other. */
export function bestOf<Thing>(all: Iterable<Thing>, text: string, nameOf: (thing: Thing) => string, order: (a: Thing, b: Thing) => number = () => 0): Thing[] {
  const fits = [...all].flatMap((thing) => {
    const points = howWell(nameOf(thing), text)
    return points === null ? [] : [{ thing, points }]
  })
  return fits.toSorted((a, b) => b.points - a.points || order(a.thing, b.thing)).map(({ thing }) => thing)
}

/** Of something that repeats one day is enough: the next open one, or the last one that is there. */
function daysOfSeries(rows: Tables, today: Day): Item[] {
  return seriesIn(rows).flatMap((series) => {
    const last = () => ownDaysOf(rows, series).map(({ item }) => item).toSorted((a, b) => byText(b.day ?? '', a.day ?? ''))[0]
    return nextOpenOf(rows, series, today) ?? last() ?? []
  })
}

const isDone = ({ status }: Item) => Number(status === 'done')

/** Lines, quick tasks and steps. What was done again and again is there once. */
export function findItems(world: World, text: string, most = MOST): Item[] {
  const { rows } = world
  const today = todayOf(world)
  const single = [...rows.items.values()].filter(
    (item) => item.repeat === null && !item.deleted_at && item.status !== 'dropped' && howWell(item.title, text) !== null && !occurrenceOf(rows, item.id),
  )
  /** Without a day it could be done now, but what is planned for today comes before it. */
  const far = ({ day }: Item) => (day === null ? 0.5 : Math.abs(daysBetween(today, day)))
  const all = bestOf(
    [...single, ...daysOfSeries(rows, today)],
    text,
    ({ title }) => title,
    (a, b) => isDone(a) - isDone(b) || far(a) - far(b) || byText(b.created_at, a.created_at),
  )
  const seen = new Set<string>()
  return all
    .filter((item) => {
      if (item.status !== 'done') return true
      const name = plain(item.title)
      return !seen.has(name) && seen.add(name)
    })
    .slice(0, most)
}

/** The small words beside it: "tomorrow 10:00", "every day", "Kitchen", "done". */
export function foundWords(world: World, item: Item): string {
  const { rows } = world
  const series = occurrenceOf(rows, item.id)?.series
  const rule = series && repeatOf(series)
  const project = item.project_id ? rows.projects.get(item.project_id)?.name : undefined
  const when = item.day && dayWords(world, item.day) + (item.start_min === null ? '' : ` ${clockWords(rows, item.start_min)}`)
  return [when ?? (project ? null : 'quick task'), rule && repeatWords(rule, series.day!), project, item.status === 'done' && 'done'].filter(Boolean).join(', ')
}

export const findHabits = (world: World, text: string, most = MOST): Habit[] =>
  bestOf(habitsOf(world.rows, todayOf(world)), text, ({ name }) => name).slice(0, most)

export const findProjects = (world: World, text: string, most = MOST): Project[] =>
  bestOf(
    [...world.rows.projects.values()].filter(({ deleted_at }) => !deleted_at),
    text,
    ({ name }) => name,
    (a, b) => Number(a.status !== 'active') - Number(b.status !== 'active') || a.sort - b.sort,
  ).slice(0, most)

/** "Friday" or "5 June" alone means that day. */
export function dayNamed(world: World, text: string): Day | null {
  const typed: Typed = { text: text.trim() }
  const { days, part } = readDays(typed, todayOf(world))
  return typed.text === '' && days.length === 1 && part === null ? days[0]! : null
}
