import { addItem, changeItem, finishItem, logMetric, type ItemFields } from './actions.ts'
import { settingsOf } from './cards.ts'
import { apply, rowId, type Change, type Tables, type World } from './changes.ts'
import { lifeMinutes, nowOf, profileOf, quickTasksOf, todayOf } from './day.ts'
import { dueWords } from './due.ts'
import { isOnlyHowOften, readRepeating, UNTIL_WHEN, type Repeating } from './every.ts'
import { tickHabit } from './habit-actions.ts'
import { habitOfItem, habitsOf, reachedOn, type Habit } from './habits.ts'
import { usualOf } from './known.ts'
import { itemsOn, linesOf } from './lines.ts'
import { isSeries, itemOf, repeatOf } from './repeat.ts'
import type { Item } from './rows.ts'
import type { MetricKey } from './start.ts'
import { addDays, formatLength, type Day } from './time.ts'
import { NO_TIME, partsOf, readDays, readDue, readLength, readTime, tidyText, toNumber, type Time, type Typed } from './when.ts'
import { clockWords, dayWords, lengthWords, repeatWords } from './words.ts'

// "Tell me your day": simple typing that is understood without any AI. "gym 6pm 60 min", "2 glasses", "move gym to 6 pm".

export interface Understood {
  /** One short line for each thing, to show while typing: "Gym, today 18:00, 60 min workout". */
  lines: string[]
  /** All of it together is one step. */
  changes: Change[]
  /** One simple sentence when it is not clear. Then nothing is changed at all. */
  problem: string | null
}

export interface Typing extends Understood {
  /** Only days like "mon wed fri" were said, so every week could be meant too. */
  couldRepeat: boolean
}

const LONGEST_TEXT = 2000

/** The things that were typed. "Gym mon wed, until June" is one thing, not two. */
const thingsIn = (text: string): string[] => {
  const things: string[] = []
  for (const part of partsOf(text.slice(0, LONGEST_TEXT))) {
    if (things.length > 0 && isOnlyHowOften(part)) things.push(`${things.pop()} ${part}`)
    else things.push(part)
  }
  return things
}

export interface ToUnderstand {
  text: string
  /** The day that is open. Without a word for the day, it is about this one. */
  day: Day
  /** Something to do goes without a day when nothing is said about it. For pages that have a place for such things. */
  loose?: boolean
}

/** What was typed. */
export function understand(world: World, { text, day, loose = false }: ToUnderstand): Typing {
  const lines: string[] = []
  const changes: Change[] = []
  const things = thingsIn(text)
  for (const part of things) {
    // Each part sees what the ones before it did, and happens a moment later than those.
    const here = { ...world, rows: apply(world.rows, changes), now: new Date(world.now.getTime() + lines.length) }
    const thing = readThing(here, part, day, loose)
    if (typeof thing === 'string') return { lines: [], changes: [], problem: thing, couldRepeat: false }
    lines.push(...thing.lines)
    changes.push(...thing.changes)
  }
  return { lines, changes, problem: null, couldRepeat: things.length === 1 && lines.length > 1 }
}

/** What one part means, or a sentence that says what is missing. */
export type Thing = Pick<Understood, 'lines' | 'changes'> | string

export const NOT_YET = 'That day has not come yet.'
const ONLY_PLANS = 'Only something to do can repeat.'

function readThing(world: World, part: string, open: Day, loose: boolean): Thing {
  const typed: Typed = { text: part }
  const repeating = readRepeating(typed, todayOf(world))
  if (typeof repeating === 'string') return repeating
  if (repeating) return readRepeated(world, part, typed, repeating, open)
  return readMove(world, part, open) ?? readSleep(world, part, open) ?? readRest(world, part, open, loose)
}

const casual = (world: World) => profileOf(world.rows)?.clock_24h === false

function readRest(world: World, part: string, open: Day, loose: boolean): Thing {
  const { rest, due_day } = readDue(part, todayOf(world))
  const typed: Typed = { text: rest }
  const { days, part: said } = readDays(typed, todayOf(world))
  const length = readLength(typed)
  // After "by Friday" a time belongs to that, and not to a plan.
  const time = due_day && days.length === 0 ? NO_TIME : readTime(typed, said, casual(world))
  const when = { ...time, length: length ?? time.length }
  const day = days[0] ?? open
  // What has to be finished some day is something to do, and never a tick or a glass of water.
  if (due_day && typed.text) return planned(world, typed.text, days.length > 0 ? days : [null], when, { due_day })

  const log = readLog(world.rows, typed.text)
  if (log) return logged(world, day, log)

  const done = /^(?:done|finished) (.+)$|^(.+) (?:done|finished)$/i.exec(typed.text)
  const known = done && readDone(world, (done[1] ?? done[2])!, day, when)
  if (known) return known
  // "yoga to 6pm" without a yoga that could be moved.
  if (days.length > 0 || when.start !== null) typed.text = typed.text.replace(/ to$/i, '')
  if (!typed.text) return when.start === null ? 'What do you want to do?' : `What do you want to do at ${clockWords(world.rows, when.start)}?`
  const isLoose = loose && when.start === null && when.window === null
  return planned(world, typed.text, days.length > 0 ? days : [isLoose ? null : open], when)
}

/** "gym every mon 7am". The words for how often are out of it already. */
function readRepeated(world: World, part: string, typed: Typed, repeating: Repeating, open: Day): Thing {
  const [, what = '', where = ''] = MOVE.exec(part) ?? []
  if (what && isOnlyWhen(world, where) && typeof findOne(itemsThere(world, open), what) !== 'string') {
    const isThere = findOne(itemsThere(world, open), what) !== null
    return isThere ? 'Click on it to change how it repeats.' : `There is no "${what}" on this day.`
  }
  if (readSleep(world, typed.text, open)) return ONLY_PLANS

  const length = readLength(typed)
  const time = readTime(typed, repeating.part, casual(world))
  const when = { ...time, length: length ?? time.length }
  if (readLog(world.rows, typed.text) || /^(?:done|finished) .|. (?:done|finished)$/i.test(typed.text)) return ONLY_PLANS
  if (/\b(?:until|till|ending)\b/i.test(typed.text)) return UNTIL_WHEN
  const title = withCapital(typed.text.replace(/ to$/i, ''))
  if (!title) return when.start === null ? 'What do you want to do?' : `What do you want to do at ${clockWords(world.rows, when.start)}?`

  // It begins on the day that is open, but never on one that is over, or at a time that has passed.
  const today = todayOf(world)
  const until = when.start ?? when.window?.window_to
  const isOver = typeof until === 'number' && until > 0 && lifeMinutes(world.rows, until) <= lifeMinutes(world.rows, nowOf(world))
  const earliest = isOver ? addDays(today, 1) : today
  const from = repeating.from ?? open
  const rule = repeating.ruleFrom(from > earliest ? from : earliest)
  if (!rule) return `${title} would end before it begins.`

  // On all days it has the same time, so a free one today is not what counts.
  const fields = { ...fieldsOf(when), ...(when.window && when.start === null && { start_min: when.window.window_from }) }
  const changes = addItem(world, { title, day: rule.first, repeat: rule.repeat, ...usualOf(world.rows, title), ...fields })
  if (changes.length === 0) return `${title} would end before it begins.`
  return { lines: [itemWords(world, apply(world.rows, changes).items.get(rowId(changes[0]!))!)], changes }
}

/** Nothing but a day, a time or how often. */
function isOnlyWhen(world: World, text: string): boolean {
  const typed: Typed = { text: text.replace(/^(?=\d)/, 'at ') }
  const repeating = readRepeating(typed, todayOf(world))
  readDays(typed, todayOf(world))
  readLength(typed)
  readTime(typed, null, casual(world))
  return repeating !== null && typed.text === ''
}

// ---------------------------------------------------------------------------
// Words
// ---------------------------------------------------------------------------
const withCapital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

/** "today 18:00", "every Mon and Wed 18:00", or only "today". A quick task has none of it. */
function whenWords(world: World, item: Item): string {
  if (!item.day) return ''
  const repeat = repeatOf(item)
  const clock = item.start_min === null ? '' : ` ${clockWords(world.rows, item.start_min)}`
  return (repeat ? repeatWords(repeat, item.day) : dayWords(world, item.day)) + clock
}

/** What a rule says now: "every Mon and Wed 18:00, until Mon 31 May". */
export const ruleWords = (world: World, series: Item): string => {
  const until = repeatOf(series)?.until
  return together(whenWords(world, series), until ? `until ${dayWords(world, until)}` : null)
}

/** "from Fri 12 Mar until Mon 31 May". When it begins today, only the end is worth a word. */
function spanWords(world: World, item: Item): string {
  const until = repeatOf(item)?.until
  const starts = isSeries(item) && item.day !== todayOf(world) && `from ${dayWords(world, item.day!)}`
  return [starts, until && `until ${dayWords(world, until)}`].filter(Boolean).join(' ')
}

const together = (...words: (string | false | null)[]) => words.filter(Boolean).join(', ')

/** An item as it would be saved: "Gym, today 18:00, 60 min workout". */
function itemWords(world: World, item: Item): string {
  const metric = item.metric_id ? world.rows.metrics.get(item.metric_id) : undefined
  const counts = metric?.unit === 'min' ? ` ${metric.name.toLowerCase()}` : ''
  const length = item.length_min !== null && lengthWords(item.length_min) + counts
  return together(item.title, whenWords(world, item), length, item.timing === 'flexible' && 'flexible', item.status === 'done' && 'done', spanWords(world, item), dueWords(world, item)?.words ?? null)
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

interface Extra {
  due_day?: Day
  done?: boolean
}

function planned(world: World, text: string, days: readonly (Day | null)[], when: Time, { due_day, done }: Extra = {}): Thing {
  const title = withCapital(text)
  const lines: string[] = []
  const changes: Change[] = []
  for (const day of days) {
    const here = { ...world, rows: apply(world.rows, changes) }
    const step = addItem(here, { title, day, ...usualOf(world.rows, title), ...fieldsOf(when), ...(due_day && { due_day }) })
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

/** What can be meant: something to do, or a habit. */
interface Meant {
  title: string
  status: Item['status']
  item?: Item
  habit?: Habit
}

export interface Named {
  text: string
  day: Day
  /** Which lines can be meant when none has exactly this title. All of them, if nothing is said. */
  fits?: (item: Item) => boolean
}

const itemsThere = (world: World, day: Day): Meant[] =>
  [...itemsOn(world.rows, day), ...quickTasksOf(world.rows, todayOf(world))].map((item) => ({
    title: item.title,
    status: item.status,
    item,
  }))

/** A line that belongs to a habit stands for it, so then there is only the line. */
function habitsThere({ rows }: World, day: Day): Meant[] {
  const linked = new Set(linesOf(rows, day).map(({ item }) => item && habitOfItem(rows, item)))
  return habitsOf(rows, day)
    .filter((habit) => habit.kind === 'build' && !linked.has(habit))
    .map((habit) => ({ title: habit.name, status: reachedOn(rows, habit, day).done ? 'done' : 'open', habit }))
}

/** What is meant by some words: the same title, else titles with all of these words. Open ones come first. */
function findByWords(all: readonly Meant[], text: string, fits: Named['fits'] = () => true): Meant[] {
  const words = wordsOf(text)
  const same = all.filter(({ title }) => wordsOf(title).join(' ') === words.join(' '))
  const near =
    same.length > 0
      ? same
      : all.filter(({ title, item }) => words.every((word) => wordsOf(title).includes(word)) && (!item || fits(item)))
  const open = near.filter(({ status }) => status === 'open')
  return open.length > 0 ? open : near
}

/** The one that is meant, a question when it could be two, or nothing. */
function findOne(all: readonly Meant[], text: string, fits?: Named['fits']): Meant | string | null {
  const [first, ...others] = findByWords(all, text, fits)
  const other = others.find(({ title }) => title !== first?.title)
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

  const found = findOne(itemsThere(world, open), what)
  if (typeof found === 'string') return found
  if (!found?.item) {
    const [habit] = findByWords(habitsThere(world, open), what)
    return full && (habit ? `"${habit.title}" is a habit. Click on it to change its time.` : `There is no "${what}" on this day.`)
  }
  const { item } = found
  const day = days[0] ?? open
  const changes = changeItem(world, { id: item.id, day, ...fieldsOf(when), ...(anytime && { timing: 'anytime' }) })
  const moved = itemOf(apply(world.rows, changes), item.id)!
  return { lines: [together(`${item.title} moves to ${whenWords(world, moved)}`, moved.timing === 'flexible' && 'flexible')], changes }
}

/**
 * "gym done". Something that was not planned is added and ticked, if it is clear that it is something that counts.
 * With a habit of that name it is the same, so its minutes are there too. Any other habit only gets its tick.
 */
function readDone(world: World, text: string, day: Day, when: Time): Thing | null {
  const found = findOne([...itemsThere(world, day), ...habitsThere(world, day)], text)
  if (typeof found === 'string') return found
  if (found?.item) return tick(world, found.item, day, when)
  if (found?.status === 'done') return `"${found.title}" is done already.`

  const { habit, title = withCapital(text) } = found ?? {}
  const usual = usualOf(world.rows, title)
  const isTimed = usual.habit_id !== null && (when.start ?? when.length) !== null
  if (usual.metric_id !== null || isTimed) return planned(world, title, [day], when, { done: true })
  if (!habit) return null
  if (day > todayOf(world)) return NOT_YET
  const changes = tickHabit(world, { id: habit.id, day, done: true })
  return changes.length > 0 ? { lines: [`${title}, done`], changes } : `"${title}" is done when its number is there.`
}

/** What waited with the quick tasks was done on the day it is about. */
function tick(world: World, item: Item, day: Day, when?: Time): Thing {
  if (item.status === 'done') return `"${item.title}" is done already.`
  const changes = changeItem(world, { id: item.id, day: item.day ?? day, ...(when && fieldsOf(when)) })
  changes.push(...finishItem({ ...world, rows: apply(world.rows, changes) }, { id: item.id }))
  return { lines: [`${item.title}, done`], changes }
}

/** The line or quick task that is meant, a question when it could be two, or nothing. */
export function findNamed(world: World, { text, day, fits }: Named): Item | string | null {
  const found = findOne(itemsThere(world, day), text, fits)
  return typeof found === 'string' ? found : (found?.item ?? null)
}

/** Ticks what has this name. Null when there is nothing like it. */
export function tickNamed(world: World, named: Named): Thing | null {
  const item = findNamed(world, named)
  return item === null || typeof item === 'string' ? item : tick(world, item, named.day)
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
