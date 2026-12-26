import { addItem, changeItem, finishItem, logMetric, type ItemFields } from './actions.ts'
import { settingsOf } from './cards.ts'
import { apply, rowId, type Change, type Tables, type World } from './changes.ts'
import { profileOf, quickTasksOf, todayOf } from './day.ts'
import { usualOf } from './known.ts'
import { linesOf } from './lines.ts'
import type { Item } from './rows.ts'
import type { MetricKey } from './start.ts'
import { formatLength, type Day } from './time.ts'
import { partsOf, readDays, readLength, readTime, tidyText, toNumber, type Time, type Typed } from './when.ts'
import { clockWords, dayWords, lengthWords } from './words.ts'

// "Tell me your day": simple typing that is understood without any AI. "gym 6pm 60 min", "2 glasses", "move gym to 6 pm".

export interface Understood {
  /** One short line for each thing, to show while typing: "Gym, today 18:00, 60 min workout". */
  lines: string[]
  /** All of it together is one step. */
  changes: Change[]
  /** One simple sentence when it is not clear. Then nothing is changed at all. */
  problem: string | null
}

const LONGEST_TEXT = 2000

/** What was typed. Without a word for the day, it is about the day that is open. */
export function understand(world: World, { text, day }: { text: string; day: Day }): Understood {
  const lines: string[] = []
  const changes: Change[] = []
  for (const part of partsOf(text.slice(0, LONGEST_TEXT))) {
    // Each part sees what the ones before it did, and happens a moment later than those.
    const here = { ...world, rows: apply(world.rows, changes), now: new Date(world.now.getTime() + lines.length) }
    const thing = readThing(here, part, day)
    if (typeof thing === 'string') return { lines: [], changes: [], problem: thing }
    lines.push(...thing.lines)
    changes.push(...thing.changes)
  }
  return { lines, changes, problem: null }
}

/** What one part means, or a sentence that says what is missing. */
export type Thing = Pick<Understood, 'lines' | 'changes'> | string

export const NOT_YET = 'That day has not come yet.'
const NO_REPEAT = 'Repeating comes later. For now, write the days, like "gym mon, wed, fri".'
const EVERY = /\b(?:every|each) (?:day|morning|afternoon|evening|night|week|weekday|month|mon|tue|wed|thu|fri|sat|sun)/i

function readThing(world: World, part: string, open: Day): Thing {
  if (EVERY.test(part)) return NO_REPEAT
  return readMove(world, part, open) ?? readSleep(world, part, open) ?? readRest(world, part, open)
}

const casual = (world: World) => profileOf(world.rows)?.clock_24h === false

function readRest(world: World, part: string, open: Day): Thing {
  const typed: Typed = { text: part }
  const { days, part: said } = readDays(typed, todayOf(world))
  const length = readLength(typed)
  const time = readTime(typed, said, casual(world))
  const when = { ...time, length: length ?? time.length }
  const day = days[0] ?? open

  const log = readLog(world.rows, typed.text)
  if (log) return logged(world, day, log)

  const done = /^(?:done|finished) (.+)$|^(.+) (?:done|finished)$/i.exec(typed.text)
  const known = done && readDone(world, (done[1] ?? done[2])!, day, when)
  if (known) return known
  // "yoga to 6pm" without a yoga that could be moved.
  if (days.length > 0 || when.start !== null) typed.text = typed.text.replace(/ to$/i, '')
  if (!typed.text) return when.start === null ? 'What do you want to do?' : `What do you want to do at ${clockWords(world.rows, when.start)}?`
  return planned(world, typed.text, days.length > 0 ? days : [open], when)
}

// ---------------------------------------------------------------------------
// Words
// ---------------------------------------------------------------------------
const withCapital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

/** "today 18:00", or only "today". A quick task has none of it. */
const whenWords = (world: World, item: Item) =>
  item.day ? dayWords(world, item.day) + (item.start_min === null ? '' : ` ${clockWords(world.rows, item.start_min)}`) : ''

const together = (...words: (string | false | null)[]) => words.filter(Boolean).join(', ')

/** An item as it would be saved: "Gym, today 18:00, 60 min workout". */
function itemWords(world: World, item: Item): string {
  const metric = item.metric_id ? world.rows.metrics.get(item.metric_id) : undefined
  const counts = metric?.unit === 'min' ? ` ${metric.name.toLowerCase()}` : ''
  const length = item.length_min !== null && lengthWords(item.length_min) + counts
  return together(item.title, whenWords(world, item), length, item.timing === 'flexible' && 'flexible', item.status === 'done' && 'done')
}

// ---------------------------------------------------------------------------
// Something to do
// ---------------------------------------------------------------------------
/** Only what was said, so that the rest of an item stays as it is. */
const fieldsOf = ({ start, length, window }: Time): ItemFields => ({
  ...(length !== null && { length_min: length }),
  ...(start !== null && { start_min: start }),
  ...(window && { timing: 'flexible', ...window }),
})

function planned(world: World, text: string, days: readonly Day[], when: Time, done = false): Thing {
  const title = withCapital(text)
  const lines: string[] = []
  const changes: Change[] = []
  for (const day of days) {
    const here = { ...world, rows: apply(world.rows, changes) }
    const step = addItem(here, { title, day, ...usualOf(world.rows, title), ...fieldsOf(when) })
    const id = rowId(step[0]!)
    if (done) step.push(...finishItem({ ...here, rows: apply(here.rows, step) }, { id }))
    changes.push(...step)
    lines.push(itemWords(world, apply(here.rows, step).items.get(id)!))
  }
  return { lines, changes }
}

// ---------------------------------------------------------------------------
// Something that is there already
// ---------------------------------------------------------------------------
const wordsOf = (text: string) => text.toLowerCase().replace(/^(?:the|my) /, '').split(' ')

export interface Named {
  text: string
  day: Day
  /** Which ones can be meant when none has exactly this title. All of them, if nothing is said. */
  fits?: (item: Item) => boolean
}

/** What is meant by some words: the same title, else titles with all of these words. Open ones come first. */
function findByWords(world: World, { text, day, fits = () => true }: Named): Item[] {
  const words = wordsOf(text)
  const all = [...linesOf(world.rows, day).flatMap(({ item }) => item ?? []), ...quickTasksOf(world.rows, todayOf(world))]
  const same = all.filter((item) => wordsOf(item.title).join(' ') === words.join(' '))
  const near = same.length > 0 ? same : all.filter((item) => words.every((word) => wordsOf(item.title).includes(word)) && fits(item))
  const open = near.filter((item) => item.status === 'open')
  return open.length > 0 ? open : near
}

/** The one that is meant, a question when it could be two, or nothing. */
export function findNamed(world: World, named: Named): Item | string | null {
  const [first, ...others] = findByWords(world, named)
  const other = others.find((item) => item.title !== first?.title)
  return first && other ? `Which one: "${first.title}" or "${other.title}"?` : (first ?? null)
}

const MOVE = /^(?:move|shift|put|reschedule) (.+?) (?:to|on|at|until) (.+)$/i
const SHORT_MOVE = /^(.+?) to (.+)$/i

/** "move gym to 6 pm", or "gym to 6 pm" when there is a gym. It is only meant like that when a time or a day follows. */
function readMove(world: World, part: string, open: Day): Thing | null {
  const full = MOVE.exec(part)
  const [, what, where] = full ?? SHORT_MOVE.exec(part) ?? []
  if (!what || !where) return null
  const typed: Typed = { text: where.replace(/^(?=\d)/, 'at ').replace(/^(?:the )?(?=(?:morning|afternoon|evening)$)/i, 'in the ') }
  const anytime = /^any ?time$/i.test(where)
  const { days, part: said } = readDays(typed, todayOf(world))
  const length = readLength(typed)
  const when = { ...readTime(typed, said, casual(world)), ...(length !== null && { length }) }
  if (typed.text && !anytime) return null

  const item = findNamed(world, { text: what, day: open })
  if (!item) return full && `There is no "${what}" on this day.`
  if (typeof item === 'string') return item
  const day = days[0] ?? open
  const changes = changeItem(world, { id: item.id, day, ...fieldsOf(when), ...(anytime && { timing: 'anytime' }) })
  const moved = apply(world.rows, changes).items.get(item.id)!
  return { lines: [together(`${item.title} moves to ${whenWords(world, moved)}`, moved.timing === 'flexible' && 'flexible')], changes }
}

/** "gym done". Something that was not planned is added and ticked, if it is clear that it is something that counts. */
function readDone(world: World, text: string, day: Day, when: Time): Thing | null {
  const counts = () => usualOf(world.rows, withCapital(text)).metric_id !== null
  return tickNamed(world, { text, day }, when) ?? (counts() ? planned(world, text, [day], when, true) : null)
}

/** Ticks what has this name. Null when there is nothing like it. */
export function tickNamed(world: World, named: Named, when?: Time): Thing | null {
  const item = findNamed(world, named)
  if (item === null || typeof item === 'string') return item
  if (item.status === 'done') return `"${item.title}" is done already.`
  // What waited with the quick tasks was done on the day it is about.
  const changes = changeItem(world, { id: item.id, day: item.day ?? named.day, ...(when && fieldsOf(when)) })
  changes.push(...finishItem({ ...world, rows: apply(world.rows, changes) }, { id: item.id }))
  return { lines: [`${item.title}, done`], changes }
}

// ---------------------------------------------------------------------------
// Something that was counted
// ---------------------------------------------------------------------------
interface Counted {
  metric: MetricKey
  value: number
  words: string
  meta?: { from: number; to: number }
}

function logged(world: World, day: Day, { words, ...log }: Counted): Thing {
  if (day > todayOf(world)) return NOT_YET
  const said = day === todayOf(world) ? '' : `, ${dayWords(world, day)}`
  return { lines: [words + said], changes: logMetric(world, { ...log, day, source: 'text' }) }
}

const COUNTS: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, 'half a': 0.5 }
const ML: Record<string, number> = { ml: 1, cl: 10, l: 1000, liter: 1000, litre: 1000 }
const WATER =
  /^(?:(?:i )?(?:drank|had) |\+ ?)?(water:? )?(\d+(?:[.,]\d+)?|half a|an?|one|two|three|four|five|six) ?(glass|cup|bottle|ml|cl|liter|litre|l)(?:e?s)?( of water| water)?$/i
const STEPS = /^(?:steps:? |(?:i )?walked )?(\d{1,3}(?:[., ]\d{3})+|\d+(?:[.,]\d+)?(?= ?k)|\d+) ?(k)?( steps?)?$/i
const PAGES = /^(\d+) pages?$/i

function readLog(rows: Tables, text: string): Counted | null {
  const [, before, count = '', unit = '', behind] = WATER.exec(text) ?? []
  // "2 cups" can be coffee, so it has to say water.
  if (unit && (before || behind || unit.toLowerCase() !== 'cup')) {
    const { glass, bottle } = settingsOf(rows, 'food')
    const one = { ...ML, glass, cup: glass, bottle }[unit.toLowerCase()]!
    const value = Math.round((COUNTS[count.toLowerCase()] ?? toNumber(count)) * one)
    const glasses = value / glass
    const words = Number.isInteger(glasses) ? `${glasses} ${glasses === 1 ? 'glass' : 'glasses'}` : `${value} ml`
    return value > 0 ? { metric: 'water_ml', value, words: `Water, ${words}` } : null
  }
  const [, steps, thousand] = (/\bsteps?\b/i.test(text) && STEPS.exec(text)) || []
  if (steps) {
    const value = Math.round(thousand ? toNumber(steps) * 1000 : Number(steps.replaceAll(/[., ]/g, '')))
    return { metric: 'steps', value, words: `Steps, ${value}` }
  }
  const pages = Number(PAGES.exec(text)?.[1] ?? 0)
  return pages > 0 ? { metric: 'pages', value: pages, words: `Pages, ${pages}` } : null
}

const LONGEST_NIGHT = 16

/** "slept 7h30", "slept 23:30 to 7". A clock time alone is a length here, and "sleep at 23:00" is a plan. */
function readSleep(world: World, part: string, open: Day): Thing | null {
  const typed: Typed = { text: part }
  const { days } = readDays(typed, todayOf(world))
  const [, much] = /^(?:i )?(?:slept|sleep) (?:for )?(?!at\b)(.+)$/i.exec(typed.text) ?? []
  if (!much) return null
  const [, h, m = '0'] = /^(\d{1,2}(?:[.,]\d+)?)(?::(\d{2}))?$/.exec(much) ?? []
  const night: Typed = { text: much.replace(/^(?=\d{1,2} ?(?:-|to\b))/, 'from ') }
  const time = h ? null : readTime(night, 'evening', false)
  const value = h ? Math.round(toNumber(h) * 60) + Number(m) : (time?.length ?? readLength(night))
  if (tidyText(h ? '' : night.text) || !value || value > LONGEST_NIGHT * 60) return null
  const meta = time?.length && time.start !== null ? { from: time.start, to: (time.start + time.length) % (24 * 60) } : undefined
  return logged(world, days[0] ?? open, { metric: 'sleep_min', value, words: `Sleep, ${formatLength(value)}`, ...(meta && { meta }) })
}
