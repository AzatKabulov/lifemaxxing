import type { Tables } from './changes.ts'
import { profileOf } from './day.ts'
import { MINUTES_PER_DAY } from './time.ts'
import { readLength, tidyText, type Typed } from './when.ts'

// Reads what was typed into a field that is only for a time or only for a length. Here a bare number is clear.

const NOON = 12 * 60
const NAMES: Record<string, number> = { noon: NOON, midnight: 0 }

/**
 * "18:00", "1830", "6pm" or "6". Null when it isn't a time.
 * With a 12-hour clock, "6" stays in the same half of the day as the time before.
 */
export function clockFrom(rows: Tables, text: string, before: number | null): number | null {
  const tidy = text.trim().toLowerCase()
  if (tidy in NAMES) return NAMES[tidy]!
  const [, h = '', m = '0', half] = /^(\d{1,2})(?:[:.]?(\d{2}))?(?: ?([ap])\.?m?\.?)?$/.exec(tidy) ?? []
  const [hour, minute] = [Number(h), Number(m)]
  if (!h || hour > 24 || minute > 59 || (half && (hour < 1 || hour > 12))) return null

  const isOpen = !half && profileOf(rows)?.clock_24h === false && hour >= 1 && hour <= 12 && !h.startsWith('0')
  if (!half && !isOpen) return (hour % 24) * 60 + minute
  const usual = hour < 8 || hour === 12
  const isLate = half ? half === 'p' : before === null ? usual : before >= NOON
  return (hour % 12) * 60 + minute + (isLate ? NOON : 0)
}

/** "45", "45 min", "1h30" or "1:30", in minutes. Null when it isn't a length. */
export function lengthFrom(text: string): number | null {
  const typed: Typed = { text: tidyText(text) }
  const [, minutes] = /^(\d{1,4})$/.exec(typed.text) ?? []
  const [, h, m] = /^(\d{1,2}):([0-5]\d)$/.exec(typed.text) ?? []
  const length = minutes ? Number(minutes) : h ? Number(h) * 60 + Number(m) : readLength(typed)
  const isRest = !minutes && !h && typed.text !== ''
  return length && length <= MINUTES_PER_DAY && !isRest ? length : null
}
