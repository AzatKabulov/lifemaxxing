import type { Window } from './day.ts'
import { addDays, isDay, MINUTES_PER_DAY, weekdayName, weekdayOf, type Day, type Weekday } from './time.ts'

// Reads days, times and lengths out of typed text. Each reader takes its words out, and what is left is the title.

export interface Typed {
  text: string
}

/** Takes the first place out of the text that fits and that `read` can make sense of. */
export function take<Result>(typed: Typed, pattern: RegExp, read: (found: RegExpExecArray) => Result | null): Result | null {
  for (const found of typed.text.matchAll(pattern)) {
    const result = read(found)
    if (result === null) continue
    typed.text = tidyText(`${typed.text.slice(0, found.index)} ${typed.text.slice(found.index + found[0].length)}`)
    return result
  }
  return null
}

export const tidyText = (text: string): string => text.replaceAll(/\s+/g, ' ').replaceAll(/^[\s:,-]+|[\s:,-]+$/g, '')

export const toNumber = (text: string): number => Number(text.replace(',', '.'))

// ---------------------------------------------------------------------------
// Days
// ---------------------------------------------------------------------------
export type Part = 'morning' | 'afternoon' | 'evening'

export const WEEKDAY = '(?:mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:r(?:s(?:day)?)?)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)'
/** "Mon, Wed and Fri": several weekdays in a row, with whatever stands between them. */
export const WEEKDAYS = `${WEEKDAY}(?:(?: ?[,/&+] ?(?:and )?| and | )${WEEKDAY})+`
export const MONTH = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)'
const MONTH_KEYS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const WEEKDAY_KEYS = ['mo', 'tu', 'we', 'th', 'fr', 'sa', 'su']

export const MAYBE_PART = '(?: (morning|afternoon|evening|night))?'
const WHOLE_LIST = new RegExp(`\\b(?:on |by )?(${WEEKDAYS})\\b${MAYBE_PART}`, 'gi')
// "Sun" is also in "sun cream", so it only counts after "on", at the end, or in front of a time.
const ONE_WEEKDAY = new RegExp(`\\b(?:(?:on|by|until|till|next|this) (${WEEKDAY})|(?!sun\\b(?! ?$| \\d| (?:at|morning|afternoon|evening|night)\\b))(${WEEKDAY}))\\b${MAYBE_PART}`, 'gi')
const NEAR = new RegExp(`\\b(?:by )?(today|(?:the )?day after tomorrow|tomorrow|yesterday)\\b${MAYBE_PART}`, 'gi')
const DATE = new RegExp(`\\b(?:on |by )?(?:the )?(\\d{1,2})(?:st|nd|rd|th|\\.)? (?:of )?${MONTH}\\b`, 'gi')
const DATE_US = new RegExp(`\\b(?:on |by )?${MONTH} (\\d{1,2})(?:st|nd|rd|th)?\\b(?![:.]\\d)`, 'gi')

const COMMAS_IN_LIST = new RegExp(
  `(?:^|(?<=\\n)) *(?:(?:every|each|on) )?${WEEKDAYS}\\b|\\b${WEEKDAYS}\\b(?= *(?:$|[,;\\n]|\\d|(?:at|from|in|for|between|after|before|until|till|every|each|weekly|starting)\\b))`,
  'gi',
)

const RANGE_OF_DAYS = new RegExp(`\\b(${WEEKDAY}) ?(?:-|to|through) ?(${WEEKDAY})\\b`, 'gi')
/** "Mon-Fri" as all of its days. But "move gym from monday to friday" is something else. */
const wholeRange = (text: string): string =>
  /^(?:move|shift|put|reschedule) /i.test(text)
    ? text
    : text.replaceAll(RANGE_OF_DAYS, (_, first: string, last: string) => {
        const from = weekdayFrom(first)
        const count = (weekdayFrom(last) - from + 7) % 7
        return Array.from({ length: count + 1 }, (__, i) => weekdayName((((from - 1 + i) % 7) + 1) as Weekday)).join('/')
      })

/** Several things are split at commas and new lines, but not inside "mon, wed, fri", "1,5 h" and "10,000". */
export const partsOf = (text: string): string[] =>
  text
    .replaceAll(COMMAS_IN_LIST, (list) => list.replaceAll(/ ?,(?: and\b)?| and\b/gi, '/').replaceAll('/ ', '/'))
    .split(/[\n;]|,(?!(?<=\d,)\d)/)
    .map((part) => wholeRange(tidyText(part.replaceAll(/[–—]/g, '-'))))
    .filter((part) => part !== '')

/** The next one, and never today. */
const nextWeekday = (today: Day, weekday: Weekday): Day => addDays(today, ((weekday - weekdayOf(today) + 6) % 7) + 1)
export const weekdayFrom = (name: string) => (WEEKDAY_KEYS.indexOf(name.slice(0, 2).toLowerCase()) + 1) as Weekday

/** The next such date from today on. 29 February can be up to eight years away. */
export function nextDate(today: Day, date: string, month: string): Day | null {
  const rest = `${String(MONTH_KEYS.indexOf(month.slice(0, 3).toLowerCase()) + 1).padStart(2, '0')}-${date.padStart(2, '0')}`
  for (let year = Number(today.slice(0, 4)), last = year + 8; year <= last; year++) {
    const day = `${year}-${rest}`
    if (isDay(day) && day >= today) return day
  }
  return null
}

export const partFrom = (name: string | undefined): Part | null => {
  const word = name?.toLowerCase()
  return word === 'night' ? 'evening' : ((word as Part | undefined) ?? null)
}

export interface Days {
  /** Empty when no day was said. Several weekdays give several days. */
  days: Day[]
  /** "Friday morning". */
  part: Part | null
}

export function readDays(typed: Typed, today: Day): Days {
  const near = { today, tomorrow: addDays(today, 1), yesterday: addDays(today, -1) }
  return (
    take(typed, WHOLE_LIST, ([, list = '', part]) => ({
      days: [...new Set([...list.matchAll(new RegExp(WEEKDAY, 'gi'))].map(([name]) => nextWeekday(today, weekdayFrom(name))))].toSorted(),
      part: partFrom(part),
    })) ??
    take(typed, NEAR, ([, word = '', part]) => ({
      days: [near[word.toLowerCase() as keyof typeof near] ?? addDays(today, 2)],
      part: partFrom(part),
    })) ??
    take(typed, /\b(?:tonight|this (morning|afternoon|evening))\b/gi, ([, part]) => ({
      days: [today],
      part: partFrom(part) ?? 'evening',
    })) ??
    take(typed, DATE, ([, date = '', month = '']) => {
      const day = nextDate(today, date, month)
      return day ? { days: [day], part: null } : null
    }) ??
    take(typed, DATE_US, ([, month = '', date = '']) => {
      const day = nextDate(today, date, month)
      return day ? { days: [day], part: null } : null
    }) ??
    take(typed, ONE_WEEKDAY, ([, after, alone, part]) => ({
      days: [nextWeekday(today, weekdayFrom(after ?? alone ?? ''))],
      part: partFrom(part),
    })) ?? { days: [], part: null }
  )
}

const DUE = /\b(?:due(?: on| by)?|by) /gi

/** Takes "by Friday" or "due 12 March" out of the text. "By 6 pm" is a time, and "stand by me" is nothing. */
export function readDue(text: string, today: Day): { rest: string; due_day: Day | null } {
  for (const found of text.matchAll(DUE)) {
    const behind = text.slice(found.index + found[0].length)
    const typed: Typed = { text: behind }
    const [due_day, ...others] = readDays(typed, today).days
    // The day has to come right after it.
    if (due_day && others.length === 0 && tidyText(behind).endsWith(typed.text)) {
      return { rest: tidyText(`${text.slice(0, found.index)} ${typed.text}`), due_day }
    }
  }
  return { rest: text, due_day: null }
}

// ---------------------------------------------------------------------------
// Lengths
// ---------------------------------------------------------------------------
const HOURS = 'h|hrs?|hours?'
const MINUTES = 'mins?|minutes?'
const LENGTHS: [words: string, minutes: (found: RegExpExecArray) => number][] = [
  [`(\\d{1,2}):(\\d{2}) ?(?:${HOURS})`, ([, h, m]) => Number(h) * 60 + Number(m)],
  ['(\\d{1,2})h(\\d{2})', ([, h, m]) => Number(h) * 60 + Number(m)],
  [
    `(\\d+(?:[.,]\\d+)?) ?(?:${HOURS})(?:(?: and)? (\\d{1,2}) ?(?:m|${MINUTES}))?`,
    ([, h = '', m = '0']) => toNumber(h) * 60 + Number(m),
  ],
  [`(\\d+) ?(?:${MINUTES})`, ([, m]) => Number(m)],
  ['(?:an|one) hour and a half', () => 90],
  ['half an? hour', () => 30],
  ['(?:a )?quarter of an hour', () => 15],
  ['(?:an|one) hour', () => 60],
]
const LENGTH_PATTERNS = LENGTHS.map(([words, minutes]) => [new RegExp(`\\b(?:for )?${words}\\b(?: of\\b)?`, 'gi'), minutes] as const)

export function readLength(typed: Typed): number | null {
  for (const [pattern, minutes] of LENGTH_PATTERNS) {
    const length = take(typed, pattern, (found) => {
      const value = Math.round(minutes(found))
      return value > 0 && value <= MINUTES_PER_DAY ? value : null
    })
    if (length !== null) return length
  }
  return null
}

// ---------------------------------------------------------------------------
// Times
// ---------------------------------------------------------------------------
/** What an hour alone means: "at 6" is the evening, but not for breakfast. */
export type Hint = Part | null

const NOON = 12 * 60
const CLOCK = "(\\d{1,2})(?:([:.])(\\d{2}))?(?: ?o'?clock)?(?: ?([ap])(?:m\\b|\\.m\\.?))?"
const END = '(?![\\w]|[:.]\\d)'
const RANGE = new RegExp(`(?<![\\w:.,])(?:(from|between|at) )?${CLOCK} ?(-|to\\b|until\\b|till\\b|and\\b) ?${CLOCK}${END}`, 'gi')
const SINGLE = new RegExp(`(?<![\\w:.,])(?:(at|around|about|by|for|before|after|from|until|till|@) ?)?${CLOCK}${END}`, 'gi')
const WORDS = /\b(?:(at|by|before|after|until|till) )?(noon|midday|midnight)\b/gi

interface Clock {
  hour: number
  minute: number
  /** Nothing to guess: "6pm", "18:00", "06:30". */
  sure: boolean
  /** It can only be a time: "6pm" or "6:30". But 2.50 is a price, and 6 can be anything. */
  clear: boolean
}

function clockOf(hour = '', sign?: string, minute?: string, half?: string): Clock | null {
  const [h, m] = [Number(hour), Number(minute ?? 0)]
  if (h > 24 || m > 59 || (half && (h < 1 || h > 12))) return null
  const full = half ? (h % 12) + (half.toLowerCase() === 'p' ? 12 : 0) : h % 24
  return { hour: full, minute: m, sure: Boolean(half) || hour.startsWith('0') || h > 12, clear: Boolean(half ?? (minute && !(sign === '.' && hour.length < 2))) }
}

const inMinutes = ({ hour, minute }: Clock) => hour * 60 + minute

/** An hour that could be both is the one people mostly mean: 1 to 7 is after noon, unless something else was said. */
function guess(clock: Clock, hint: Hint, casual: boolean): number {
  if (clock.sure) return inMinutes(clock)
  let { hour } = clock
  if (hint === 'evening') hour = hour >= 5 ? (hour + 12) % 24 : hour
  else if (hint !== 'morning' && hour <= (casual ? 7 : 5)) hour += 12
  return inMinutes({ ...clock, hour })
}

const both = (clock: Clock) => (clock.sure ? [inMinutes(clock)] : [inMinutes(clock) % NOON, (inMinutes(clock) % NOON) + NOON])
/** How long it takes until the clock shows that time. The same time again is a whole day away. */
export const minutesTo = (from: number, to: number): number => (to - from + MINUTES_PER_DAY) % MINUTES_PER_DAY || MINUTES_PER_DAY

/** "2-3pm": one end helps to understand the other one. */
function betweenOf(a: Clock, b: Clock, hint: Hint, casual: boolean): [from: number, to: number] {
  if (b.sure && !a.sure) {
    const to = inMinutes(b)
    const starts = both(a)
    return [starts.findLast((from) => from < to) ?? starts[1]!, to]
  }
  const from = guess(a, hint, casual)
  return [from, both(b).toSorted((x, y) => minutesTo(from, x) - minutesTo(from, y))[0]!]
}

const LATE = 0
const EARLY = 8 * 60
export const PARTS: Record<Part, Window> = {
  morning: { window_from: EARLY, window_to: NOON },
  afternoon: { window_from: NOON, window_to: 18 * 60 },
  evening: { window_from: 18 * 60, window_to: LATE },
}
const beforeThat = (at: number): Window => ({ window_from: at > EARLY + 120 || at < 240 ? EARLY : at - 120, window_to: at })

export interface Time {
  start: number | null
  /** Only when both ends were said. */
  length: number | null
  window: Window | null
}

export const NO_TIME: Time = { start: null, length: null, window: null }

/** What a time means together with the word in front of it. */
function meant(word: string | undefined, at: number): Time {
  if (word === 'after') return { ...NO_TIME, window: { window_from: at, window_to: LATE } }
  if (word && ['before', 'by', 'until', 'till'].includes(word)) return { ...NO_TIME, window: beforeThat(at) }
  return { ...NO_TIME, start: at }
}

/** `casual`: "6:30" can mean the evening too, because the owner uses a 12-hour clock. */
export function readTime(typed: Typed, said: Hint, casual: boolean): Time {
  const word = /\b(?:(morning|breakfast|wake|get up)|(evening|night|dinner|bed|sleep)|(afternoon|lunch))\b/i.exec(typed.text)
  const hint = said ?? (word && (word[1] ? 'morning' : word[2] ? 'evening' : 'afternoon'))

  const range = take(typed, RANGE, ([, before, h1, s1, m1, p1, sign, h2, s2, m2, p2]) => {
    const [a, b, word1] = [clockOf(h1, s1, m1, p1), clockOf(h2, s2, m2, p2), before?.toLowerCase()]
    if (!a || !b || (sign?.toLowerCase() === 'and' && word1 !== 'between') || !(word1 || a.clear || b.clear)) return null
    const [from, to] = betweenOf(a, b, hint, casual || Boolean(word1) || !a.clear)
    if (word1 === 'between') return { ...NO_TIME, window: { window_from: from, window_to: to } }
    return { ...NO_TIME, start: from, length: minutesTo(from, to) }
  })
  const time =
    range ??
    take(typed, WORDS, ([, before, name]) => meant(before?.toLowerCase(), name?.toLowerCase() === 'midnight' ? 0 : NOON)) ??
    take(typed, SINGLE, ([, before, h, sign, m, half]) => {
      const [clock, word1] = [clockOf(h, sign, m, half), before?.toLowerCase()]
      if (!clock || !(clock.clear || (word1 && ['at', '@', 'before', 'after'].includes(word1)))) return null
      return meant(word1, guess(clock, hint, casual || Boolean(word1)))
    })
  // The part of the day is only a window when there is no time: "at 6 in the morning".
  const part = take(typed, /\b(?:in the (morning|afternoon|evening)|at night)\b/gi, ([, name]) => partFrom(name) ?? 'evening') ?? said
  return time ?? { ...NO_TIME, window: part && PARTS[part] }
}
