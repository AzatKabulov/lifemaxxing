import { glassOf, settingsOf } from './cards.ts'
import type { Tables } from './changes.ts'
import type { Log } from './rows.ts'
import { findMetric } from './start.ts'
import type { Day } from './time.ts'

// Amounts of water: how they are read, stepped through and said. Inside, all of it is ml.

/** Smaller or bigger than this is a slip of the hand. */
const LEAST = 10
const MOST = 10_000
/** Below this a bare number means liters, because nobody has a glass of 2 ml. */
const LITERS_BELOW = 20

const UNITS: Record<string, number> = { ml: 1, cl: 10, l: 1000, liter: 1000, litre: 1000 }

/** "250", "250 ml", "33 cl", "1.5 l" or "1.5", in ml. Null when it isn't an amount. */
export function mlFrom(text: string): number | null {
  const [, number, unit] = /^(\d+(?:[.,]\d+)?) ?(?:(ml|cl|l|liter|litre)s?)?$/.exec(text.trim().toLowerCase()) ?? []
  if (!number) return null
  const value = Number(number.replace(',', '.'))
  const ml = Math.round(value * (UNITS[unit ?? ''] ?? (value < LITERS_BELOW ? 1000 : 1)))
  return ml >= LEAST && ml <= MOST ? ml : null
}

/** The next round amount, up or down. */
export const stepMl = (ml: number, by: 1 | -1, size: number): number =>
  Math.min(MOST, Math.max(size, (by === 1 ? Math.floor(ml / size) + 1 : Math.ceil(ml / size) - 1) * size))

/** "1.5", for "1 of 1.5 L". */
export const litres = (ml: number): string => String(Math.round(ml / 10) / 100)

/** How many glasses that is, with one digit behind the point at most. */
export const glassesOf = (rows: Tables, ml: number): number => Math.round((ml / glassOf(rows)) * 10) / 10

/** What was drunk at once: "1 glass", "1 bottle" or "300 ml". */
export function waterWords(rows: Tables, ml: number): string {
  const { glass, bottle } = settingsOf(rows, 'food')
  return ml === glass ? '1 glass' : ml === bottle ? '1 bottle' : `${ml} ml`
}

const isBefore = (a: Log, b: Log) => (a.at === b.at ? a.id < b.id : a.at < b.at)

/** Everything that was drunk on a day, one after the other. */
export function drinksOn(rows: Tables, day: Day): Log[] {
  const metric = findMetric(rows, 'water_ml')
  return [...rows.logs.values()]
    .filter((log) => log.day === day && log.metric_id === metric?.id && !log.deleted_at)
    .toSorted((a, b) => (isBefore(a, b) ? -1 : 1))
}

/** False for something that was written down later. It has a time too, but nobody ever said that one. */
export const isTimeKnown = ({ at, created_at, source }: Log): boolean => at === created_at || source === 'item'
