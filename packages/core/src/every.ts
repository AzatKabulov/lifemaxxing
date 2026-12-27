import { firstDayOf, nextDays, readRepeat, type Repeat } from './repeat.ts'
import { BLANK } from './rows.ts'
import { addDays, isDay, weekdayOf, type Day, type Weekday } from './time.ts'
import { MAYBE_PART, MONTH, nextDate, partFrom, readDays, take, tidyText, WEEKDAY, weekdayFrom, WEEKDAYS, type Part, type Typed } from './when.ts'
import { shortDays } from './words.ts'

// Reads how something repeats out of typed text: "every 2 weeks on mon", "weekdays", "until June", "for 3 weeks".
// What can't be done is refused in simple words, and never half understood.

// ---------------------------------------------------------------------------
// What can not be done
// ---------------------------------------------------------------------------
export const UNTIL_WHEN = 'Until when? Try "until June", "until 5 June" or "for 3 weeks".'
const HOW_MANY = 'Something can repeat every 1 to 999 days, weeks, months or years.'
const HOW_OFTEN = 'How often? Try "every 2 weeks", "every mon and thu" or "every month on the 1st".'
const EACH = '(?:every|each)'
const TIMES = '(?:twice|\\d+ ?(?:x|times)|two times|three times|four times|five times|six times)'

const REFUSED: [words: RegExp, says: string][] = [
  [
    new RegExp(`\\b(?:${EACH} (?:\\S+ )?(?:hours?|minutes?|half hour)|hourly|${TIMES} (?:(?:a|per|${EACH}) day|daily))\\b`, 'i'),
    'Something can repeat on days, but not within a day.',
  ],
  [
    new RegExp(`\\b${TIMES} (?:a|per|${EACH}) (?:week|month|year)\\b`, 'i'),
    'I can only repeat on certain days, like "every mon and thu". For "3 times a week", make a habit.',
  ],
  [
    new RegExp(`\\b(?:first|1st|last|(?:second|2nd|third|3rd|fourth|4th)(?= ${WEEKDAY} of)) ${WEEKDAY}\\b(?= of|$)|\\b${EACH} (?:first|1st|last) ${WEEKDAY}\\b`, 'i'),
    'I can\'t do "the first Monday of a month" yet. Try "every month on the 1st" or "every 4 weeks on mon".',
  ],
  [
    new RegExp(`\\b(?:${EACH}|the) \\d{1,2}(?:st|nd|rd|th)? ?(?:and|&|/) ?(?:the )?\\d{1,2}(?:st|nd|rd|th)\\b`, 'i'),
    'Only one date in a month. Add it once for each date.',
  ],
  [new RegExp(`\\b${EACH} ${MONTH}\\b(?! \\d)`, 'i'), 'On which day? Try "every 1 April".'],
]
/** Still there after everything was read: "every other weekday", "every few days". */
const NOT_READ = new RegExp(
  `\\b(?:${EACH} (?:\\S+ ){0,2}(?:days?|weeks?|weekdays?|weekends?|months?|years?|mornings?|afternoons?|evenings?|nights?|${WEEKDAY})|${EACH} now and then|alternate days)\\b`,
  'i',
)
const TWO_TIMES = new RegExp(`\\b(?:and|&) (?:on |every )?${WEEKDAY}\\b`, 'i')
const WITHOUT = new RegExp(`\\b(?:except|but not|not|apart from|excluding|skip)(?: for)?(?: on)?(?: the)? (?:${WEEKDAY}s?|weekends?|holidays?|weekdays?)\\b`, 'i')

// ---------------------------------------------------------------------------
// How often
// ---------------------------------------------------------------------------
type Often = Pick<Repeat, 'every'> & { step?: number; weekdays?: Weekday[]; date?: number; part?: Part | null }

const NUMBERS: Record<string, number> = {
  other: 2, second: 2, two: 2, third: 3, three: 3, fourth: 4, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
}
const STEP = `(?:(${Object.keys(NUMBERS).join('|')}|\\d+)(?:st|nd|rd|th)? )?`
const stepOf = (word = '') => (word === '' ? 1 : (NUMBERS[word.toLowerCase()] ?? Number(word)))

/** "Plan weekends away" is a title. Words like that only say how often at an end, behind "on", or in front of a time. */
const THEN = '(?= ?(?:$|\\d|(?:at|on|in|for|from|until|till|starting|before|after|around|between|every|each|morning|afternoon|evening|night)\\b))'
const some = (words: string) => `(?:(?:^|(?<=^# )|\\b(?:on|at) )${words}\\b|\\b${words}\\b${THEN})`

const FULL = '(?:mon|tues|wednes|thurs|fri|satur|sun)days'
const FULLS = `${FULL}(?:(?: ?[,/&+] ?(?:and )?| and | )${FULL})*`
const ALL = new RegExp(WEEKDAY, 'gi')
const weekdaysIn = (text: string): Weekday[] => [...new Set([...text.matchAll(ALL)].map(([name]) => weekdayFrom(name)))].toSorted((a, b) => a - b)

const WORKDAYS: Weekday[] = [1, 2, 3, 4, 5]
const UNITS: Record<string, Often> = {
  day: { every: 'day' },
  week: { every: 'week' },
  month: { every: 'month' },
  year: { every: 'year' },
  fortnight: { every: 'week', step: 2 },
  quarter: { every: 'month', step: 3 },
}
/** "daily" stands at the end or in front of a time. "Daily standup" and "the weekly report" are titles. */
const ADVERBS: Record<string, Often> = {
  daily: { every: 'day' },
  everyday: { every: 'day' },
  nightly: { every: 'day', part: 'evening' },
  weekly: { every: 'week' },
  fortnightly: { every: 'week', step: 2 },
  monthly: { every: 'month' },
  quarterly: { every: 'month', step: 3 },
  yearly: { every: 'year' },
  annually: { every: 'year' },
}
const LAST_DAY = `(?:(?:at |on )?the (?:end|last day) of ${EACH}|${EACH} last day of (?:the|a)) month`
const ON_DATE = '(?:on )?the (last day|(\\d{1,2})(?:st|nd|rd|th)?)'
const dateFrom = (words: string, number: string | undefined) => (/last/i.test(words) ? 31 : Number(number))
const isDate = (date: number) => date >= 1 && date <= 31

const of = (words: string) => new RegExp(words, 'gi')
const PATTERNS: [words: RegExp, read: (found: RegExpExecArray) => Often | null][] = [
  [of(`\\b${LAST_DAY}\\b`), () => ({ every: 'month', date: 31 })],
  // "on the 1st of every month", "every month on the last day", "monthly on the 15th"
  [
    of(`\\b${ON_DATE} of ${EACH} ${STEP}months?\\b`),
    ([, words = '', number, step]) => ({ every: 'month', step: stepOf(step), date: dateFrom(words, number) }),
  ],
  [
    of(`\\b(?:${EACH} ${STEP}months?|monthly) ${ON_DATE}\\b`),
    ([, step, words = '', number]) => ({ every: 'month', step: stepOf(step), date: dateFrom(words, number) }),
  ],
  // "every 5 june"
  [of(`\\b${EACH} (?=\\d{1,2}(?:st|nd|rd|th)? ${MONTH}\\b|${MONTH} \\d{1,2}\\b)`), () => ({ every: 'year' })],
  // "every 2 weeks on mon and thu"
  [
    of(`\\b(?:${EACH} ${STEP}weeks?|weekly) on (${WEEKDAYS}|${WEEKDAY})\\b${MAYBE_PART}`),
    ([, step, list = '', part]) => ({ every: 'week', step: stepOf(step), weekdays: weekdaysIn(list), part: partFrom(part) }),
  ],
  // "every mon, wed and fri", "every other saturday"
  [
    of(`\\b(?:on )?${EACH} ${STEP}(${WEEKDAYS}|${WEEKDAY})s?\\b${MAYBE_PART}`),
    ([, step, list = '', part]) => ({ every: 'week', step: stepOf(step), weekdays: weekdaysIn(list), part: partFrom(part) }),
  ],
  [of(`(?:\\b(?:on )?${EACH} (?:week[ -]?day|work(?:ing )?day)\\b|${some('(?:weekdays|workdays)')})${MAYBE_PART}`), ([, part]) => ({ every: 'week', weekdays: WORKDAYS, part: partFrom(part) })],
  [of(`(?:\\b(?:(?:on|at) )?${EACH} weekend\\b|${some('weekends')})${MAYBE_PART}`), ([, part]) => ({ every: 'week', weekdays: [6, 7], part: partFrom(part) })],
  // "mondays every 2 weeks"
  [
    of(`\\b(?:on )?(${FULLS}) ${EACH} ${STEP}weeks?\\b${MAYBE_PART}`),
    ([, list = '', step, part]) => ({ every: 'week', step: stepOf(step), weekdays: weekdaysIn(list), part: partFrom(part) }),
  ],
  // "mondays and thursdays"
  [of(`\\b(?:on )?(${FULLS})\\b${MAYBE_PART}`), ([, list = '', part]) => ({ every: 'week', weekdays: weekdaysIn(list), part: partFrom(part) })],
  [of(`\\b${EACH} (morning|afternoon|evening|night)\\b`), ([, part]) => ({ every: 'day', part: partFrom(part) })],
  [
    of(`\\b${EACH} (?:single )?${STEP}(day|week|month|year|fortnight|quarter)s?\\b(?! of\\b)`),
    ([, step, unit = '']) => {
      const often = UNITS[unit.toLowerCase()]!
      return { ...often, step: stepOf(step) * (often.step ?? 1) }
    },
  ],
  [of('\\bonce (?:a|per|every) (day|week|month|year)\\b'), ([, unit = '']) => UNITS[unit.toLowerCase()]!],
  // "every 15th"
  [of(`\\b(?:on )?${EACH} (\\d{1,2})(?:st|nd|rd|th)\\b`), ([, date]) => ({ every: 'month', date: Number(date) })],
  [
    of(`(?<=\\S )(${Object.keys(ADVERBS).join('|')})\\b(?= ?(?:$|\\d|(?:at|on|in|for|from|until|till|starting|before|after|around|between)\\b))`),
    ([, word = '']) => ADVERBS[word.toLowerCase()]!,
  ],
]

function readOften(typed: Typed): Often | null {
  for (const [words, read] of PATTERNS) {
    const often = take(typed, words, read)
    if (often) return often
  }
  return null
}

// ---------------------------------------------------------------------------
// From when, and until when
// ---------------------------------------------------------------------------
const YEAR = '(?: (20\\d\\d))?'
const DATE = `(?:the )?(\\d{1,2})(?:st|nd|rd|th|\\.)? (?:of )?${MONTH}${YEAR}`
const DATE_US = `${MONTH} (\\d{1,2})(?:st|nd|rd|th)?(?!:)\\b${YEAR}`
const START = '(?:starting|beginning|from|as of)(?: (?:on|from))?'
const END = '(?:until|till|til|up to|ending(?: on)?)'

/** The next such date from a day on, or in the year that was said. */
const dateIn = (from: Day, date: string, month: string, year: string | undefined) =>
  nextDate(year ? `${year}-01-01` : from, date, month)
const monthAfter = (day: Day) => `${addDays(`${day.slice(0, 7)}-28`, 4).slice(0, 7)}-01`
const monthsLater = (day: Day, count: number): Day => {
  let first = `${day.slice(0, 7)}-01`
  for (let i = 0; i < count; i++) first = monthAfter(first)
  const last = addDays(monthAfter(first), -1)
  const same = `${first.slice(0, 7)}-${day.slice(8)}`
  return isDay(same) ? same : last
}

const NEAR = '(today|tomorrow|(?:the )?day after tomorrow)'
/** A day behind "from" or "until", or null when there is none. The first pattern that fits is the one that is meant. */
function readDay(typed: Typed, before: string, from: Day): Day | null {
  const near = (text: string) => readDays({ text }, from).days[0] ?? null
  return (
    take(typed, of(`\\b${before} ${DATE}\\b`), ([, date = '', month = '', year]) => dateIn(from, date, month, year)) ??
    take(typed, of(`\\b${before} ${DATE_US}`), ([, month = '', date = '', year]) => dateIn(from, date, month, year)) ??
    take(typed, of(`\\b${before} (?:next )?(${WEEKDAY})\\b`), ([, name = '']) => near(`on ${name}`)) ??
    take(typed, of(`\\b${before} ${NEAR}\\b`), ([, name = '']) => near(name))
  )
}

/** The first and the last day of this or the next week, month or year. */
function spanOf(today: Day, which: string, unit: string): [first: Day, last: Day] {
  const isNext = /next/i.test(which)
  if (/week/i.test(unit)) {
    const monday = addDays(today, 1 - weekdayOf(today) + (isNext ? 7 : 0))
    return [monday, addDays(monday, 6)]
  }
  if (/month/i.test(unit)) {
    const first = isNext ? monthAfter(today) : `${today.slice(0, 7)}-01`
    return [first, addDays(monthAfter(first), -1)]
  }
  const year = Number(today.slice(0, 4)) + (isNext ? 1 : 0)
  return [`${year}-01-01`, `${year}-12-31`]
}

const readStart = (typed: Typed, today: Day): Day | null =>
  readDay(typed, START, today) ??
  take(typed, of(`\\b${START} ${MONTH}${YEAR}\\b`), ([, month = '', year]) => dateIn(today, '1', month, year)) ??
  take(typed, of(`\\b${START} (next) (week|month|year)\\b`), ([, which = '', unit = '']) => spanOf(today, which, unit)[0])

/** "Every day this week", "every day in June". */
const readSpan = (typed: Typed, today: Day): [first: Day, last: Day] | null =>
  take(typed, of('\\b(this|next) (week|month|year)\\b'), ([, which = '', unit = '']) => spanOf(today, which, unit)) ??
  take(typed, of(`\\b(?:in|during|all) ${MONTH}${YEAR}\\b`), ([, month = '', year]) => {
    // In the middle of June, "in June" is this one.
    const first = dateIn(`${today.slice(0, 7)}-01`, '1', month, year)!
    return [first, addDays(monthAfter(first), -1)]
  })

/** The last day. "Until June" ends when June begins, and "until 5 June" has that day in it. */
function readEnd(typed: Typed, from: Day): Day | null {
  const endOf = `\\b(?:${END} (?:the )?end of|for the rest of) `
  return (
    take(typed, of(`${endOf}(?:the |this )?(week|month|year)\\b`), ([, unit = '']) => spanOf(from, 'this', unit)[1]) ??
    take(typed, of(`${endOf}${MONTH}${YEAR}\\b`), ([, month = '', year]) => addDays(monthAfter(dateIn(`${from.slice(0, 7)}-01`, '1', month, year)!), -1)) ??
    readDay(typed, END, from) ??
    take(typed, of(`\\b${END} ${MONTH}${YEAR}\\b`), ([, month = '', year]) => addDays(dateIn(addDays(from, 1), '1', month, year)!, -1)) ??
    take(typed, of(`\\b${END} (20\\d\\d)\\b(?!-)`), ([, year]) => `${Number(year) - 1}-12-31`)
  )
}

/** The last day in a field of its own: "June", "5 June" or "friday". Null when it is none from this day on. */
export function readUntil(text: string, from: Day): Day | null {
  const typed: Typed = { text: tidyText(`until ${text.replace(/^ *(?:until|till) /i, '').replace(new RegExp(`^ *${WEEKDAY}\\b,? (?=\\d)`, 'i'), '')}`) }
  const last = readEnd(typed, from)
  return last !== null && last >= from && typed.text === '' ? last : null
}

type Length = { count: number; unit: string }
/** "for 3 weeks" and "10 times" can only be worked out from the first day. */
const readLength = (typed: Typed): Length | null =>
  take(typed, /\bfor (?:the next )?(an?|\d+|two|three|four|five|six|ten) (day|week|month|year)s?\b/gi, ([, count = '', unit = '']) => ({
    count: /^an?$/i.test(count) ? 1 : (NUMBERS[count.toLowerCase()] ?? Number(count)),
    unit: unit.toLowerCase(),
  })) ?? take(typed, /\b(?:for )?(\d+) ?(?:x|times)(?!\w)/gi, ([, count]) => ({ count: Number(count), unit: 'time' }))

// ---------------------------------------------------------------------------
// All of it
// ---------------------------------------------------------------------------
export interface Repeating {
  /** The rule for something that begins on this day at the earliest. Or a sentence, when that makes no sense. */
  ruleFrom: (day: Day) => { repeat: Repeat; first: Day } | null
  /** The first day that was said. */
  from: Day | null
  part: Part | null
}

const MOST_STEPS = 999
const MOST_TIMES = 1000

const weekdaysOf = (days: readonly Day[]) => days.map(weekdayOf).toSorted((a, b) => a - b)
const rowFor = (day: Day, repeat: Repeat) => ({ ...BLANK.items, day, repeat })

function lastOf({ count, unit }: Length, repeat: Repeat, first: Day): Day | null {
  if (unit === 'time') return nextDays(rowFor(first, repeat), first, Math.min(count, MOST_TIMES)).at(-1) ?? null
  if (unit === 'day' || unit === 'week') return addDays(first, count * (unit === 'week' ? 7 : 1) - 1)
  return addDays(monthsLater(first, count * (unit === 'year' ? 12 : 1)), -1)
}

const THING = '#'
/** Only "every monday" or "until June", without anything to do. Then it belongs to what stands before it. */
export function isOnlyHowOften(text: string): boolean {
  // "Daily" only counts behind something.
  const typed: Typed = { text: `${THING} ${text}` }
  const often = readOften(typed)
  const [start, end, length] = [readStart(typed, '2000-01-01'), readEnd(typed, '2000-01-01'), readLength(typed)]
  return typed.text === THING && Boolean(often ?? start ?? end ?? length)
}

/**
 * How something repeats, a sentence when that is not possible, or null when it doesn't. The words for it are taken out.
 * A list of weekdays with an end repeats too: "gym mon wed until June".
 */
export function readRepeating(typed: Typed, today: Day): Repeating | string | null {
  const refused = REFUSED.find(([words]) => words.test(typed.text))
  if (refused) return refused[1]
  const before = typed.text
  let often = readOften(typed)
  if (often && WITHOUT.test(typed.text)) return 'I can\'t leave out days yet. Add it first, then remove the days you don\'t want.'

  const begins = readStart(typed, today)
  const span = often && !begins ? readSpan(typed, today) : null
  const start = begins ?? span?.[0] ?? null
  const rest = typed.text
  const end = span?.[1] ?? readEnd(typed, start ?? today)
  const length = readLength(typed)
  if (!often && (start ?? end ?? length)) {
    const days = weekdaysIn(new RegExp(`\\b(?:${WEEKDAYS}|${WEEKDAY})\\b`, 'i').exec(typed.text)?.[0] ?? '')
    if (days.length === 0) {
      // "Walk for 3 days" and "finish it until friday" can be titles. A month can only be an end.
      const month = new RegExp(`\\b${END} (?:the end of )?(${MONTH})(?: 20\\d\\d)?$`, 'i').exec(rest)
      typed.text = before
      return month ? `How often? Try "every day until ${month[1]!.charAt(0).toUpperCase()}${month[1]!.slice(1).toLowerCase()}".` : null
    }
    often = { every: 'week' }
  }
  if (!often) {
    typed.text = before
    return NOT_READ.test(before) ? HOW_OFTEN : null
  }
  if (NOT_READ.test(typed.text)) return HOW_OFTEN
  if (TWO_TIMES.test(typed.text)) return 'I can only do one time for all days. Write two things, with a comma between them.'

  const { step = 1, date } = often
  if (date !== undefined && !isDate(date)) return `No month has a day ${date}.`
  if (step < 1 || step > MOST_STEPS) return HOW_MANY
  if (length && length.count < 1) return UNTIL_WHEN

  const said = often.every === 'week' && often.weekdays ? { days: [], part: null } : readDays(typed, today)
  const weekdays = often.weekdays ?? (often.every === 'week' && said.days.length > 0 ? weekdaysOf(said.days) : undefined)
  if (often.every !== 'week' && said.days.length > 1) return `Every ${often.every}, or only on ${shortDays(weekdaysOf(said.days))}?`

  const repeat: Omit<Repeat, 'until'> = { every: often.every, step, ...(weekdays && { weekdays }), ...(date !== undefined && { date }) }
  return {
    // A weekday that was said is in the rule already, so it can begin today.
    from: start ?? (often.every === 'week' ? null : (said.days[0] ?? null)),
    part: often.part ?? said.part,
    ruleFrom: (day) => {
      const rule = readRepeat({ ...repeat, until: null }, day)!
      const first = firstDayOf(rule, day)
      const until = [end, length && lastOf(length, rule, first)].filter((last) => last !== null).toSorted()[0] ?? null
      return until !== null && until < first ? null : { repeat: { ...rule, until }, first }
    },
  }
}
