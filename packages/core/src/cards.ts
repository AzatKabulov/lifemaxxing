import { set, type Action, type Tables } from './changes.ts'
import type { Rows } from './rows.ts'

/** The cards of the Today page in their first order. A new card only needs a line here: it is added at the next visit. */
export const CARDS = [
  { key: 'quick_tasks', name: 'Quick tasks', size: 'wide' },
  { key: 'focus', name: 'Focus timer', size: 'small' },
  { key: 'food', name: 'Food and water', size: 'small' },
  { key: 'sleep', name: 'Sleep', size: 'small' },
  { key: 'quit', name: 'Quitting', size: 'small' },
  { key: 'move', name: 'Move my body', size: 'small' },
  { key: 'supplements', name: 'Supplements', size: 'small' },
  { key: 'habits', name: 'Habits', size: 'small' },
  { key: 'reading', name: 'Reading', size: 'small' },
  { key: 'people', name: 'People I love', size: 'small' },
  { key: 'calm', name: 'Calm mind', size: 'small' },
  { key: 'projects', name: 'My projects', size: 'wide' },
  { key: 'quote', name: 'Quote', size: 'small' },
] as const satisfies readonly { key: string; name: string; size: Rows['cards']['size'] }[]

export type CardKey = (typeof CARDS)[number]['key']
export type CardRow = Rows['cards'] & { key: CardKey }

const isKnown = (card: Rows['cards']): card is CardRow => CARDS.some(({ key }) => key === card.key)

export const findCard = (rows: Tables, key: CardKey): Rows['cards'] | undefined =>
  [...rows.cards.values()].find((card) => card.key === key)

const byPlace = (a: Rows['cards'], b: Rows['cards']) => a.sort - b.sort || Number(a.key > b.key) - Number(a.key < b.key)

/** All cards in the order of the owner, also the hidden ones. */
export const allCardsOf = (rows: Tables): CardRow[] => [...rows.cards.values()].filter(isKnown).toSorted(byPlace)

/** The cards that show. */
export const cardsOf = (rows: Tables): CardRow[] => allCardsOf(rows).filter(({ visible }) => visible)

// ---------------------------------------------------------------------------
// The grid
// ---------------------------------------------------------------------------
const PARTS = 6

/** How many of the 6 parts of a row a card takes: on a laptop, and where two cards stand side by side. */
export interface GridPlace<Key extends string = string> {
  key: Key
  wide: number
  half: number
}

/** They are low and wide, so they look right only in a row of their own. */
const ALONE: ReadonlySet<string> = new Set<CardKey>(['quick_tasks'])
export const isAlone = (key: string): boolean => ALONE.has(key)

/** Fills row after row. What is left over in a row is shared by its cards, so there is never a hole. */
function fill(cards: readonly Pick<Rows['cards'], 'key' | 'size'>[], sizes: Record<Rows['cards']['size'], number>): number[] {
  const all: number[] = []
  let row: number[] = []
  const close = () => {
    const left = PARTS - row.reduce((sum, part) => sum + part, 0)
    all.push(...row.map((part) => part + left / row.length))
    row = []
  }
  for (const { key, size } of cards) {
    const part = isAlone(key) ? PARTS : sizes[size]
    if (row.length > 0 && row.reduce((sum, one) => sum + one, part) > PARTS) close()
    row.push(part)
  }
  if (row.length > 0) close()
  return all
}

/** Where every card stands. Any order looks finished, also when a card is hidden. */
export function gridOf<Key extends string>(cards: readonly { key: Key; size: Rows['cards']['size'] }[]): GridPlace<Key>[] {
  const wide = fill(cards, { small: 2, wide: 4 })
  const half = fill(cards, { small: 3, wide: 6 })
  return cards.map(({ key }, i) => ({ key, wide: wide[i]!, half: half[i]! }))
}

// ---------------------------------------------------------------------------
// The owner arranges them
// ---------------------------------------------------------------------------
export const showCard: Action<{ key: CardKey; visible: boolean }> = (world, { key, visible }) => {
  const card = findCard(world.rows, key)
  return card ? set('cards', card, { visible }) : []
}

export const sizeCard: Action<{ key: CardKey; size: Rows['cards']['size'] }> = (world, { key, size }) => {
  const card = findCard(world.rows, key)
  return card && !isAlone(key) ? set('cards', card, { size }) : []
}

/** In steps of ten, so that a later card fits in between. */
export const placeOf = (index: number): number => (index + 1) * 10

/** Puts a card before another one. `null` is the end. */
export const moveCard: Action<{ key: CardKey; before: CardKey | null }> = (world, { key, before }) => {
  const cards = [...world.rows.cards.values()].toSorted(byPlace)
  const card = findCard(world.rows, key)
  if (!card || key === before) return []
  const rest = cards.filter((one) => one !== card)
  const place = before === null ? rest.length : rest.findIndex((one) => one.key === before)
  if (place < 0) return []
  return rest.toSpliced(place, 0, card).flatMap((one, i) => set('cards', one, { sort: placeOf(i) }))
}

/** Order, sizes and hidden cards as at the start. The settings stay. */
export const resetCards: Action<object> = (world) =>
  CARDS.flatMap(({ key, size }, i) => {
    const card = findCard(world.rows, key)
    return card ? set('cards', card, { visible: true, size, sort: placeOf(i) }) : []
  })

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------
export interface Settings {
  /** Both in ml. */
  food: { glass: number; bottle: number }
  /** Without a list of the owner, the quotes are our own. */
  quote: { list: readonly string[] | null }
}

const START: Settings = { food: { glass: 250, bottle: 500 }, quote: { list: null } }

const isAmount = (value: unknown) => typeof value === 'number' && value > 0
const isList = (value: unknown) => Array.isArray(value) && value.every((one) => typeof one === 'string')

/** The settings of a card: the start values, with what the owner changed on top. */
export function settingsOf<Key extends keyof Settings>(rows: Tables, key: Key): Settings[Key] {
  const saved = findCard(rows, key)?.settings ?? {}
  const makesSense = (name: string) => (key === 'food' ? isAmount(saved[name]) : isList(saved[name]))
  const own = Object.keys(START[key]).filter((name) => makesSense(name)).map((name) => [name, saved[name]])
  return { ...START[key], ...Object.fromEntries(own) }
}

export type SettingsChange = { [Key in keyof Settings]: { key: Key; settings: Partial<Settings[Key]> } }[keyof Settings]

/** Only what differs from the start values is saved. So a later version can bring better ones. */
export const changeSettings: Action<SettingsChange> = (world, { key, settings }) => {
  const card = findCard(world.rows, key)
  if (!card) return []
  const start = START[key] as Record<string, unknown>
  const next = Object.entries({ ...card.settings, ...settings }).filter(([name, value]) => value !== start[name])
  return set('cards', card, { settings: Object.fromEntries(next) })
}

/** How much one glass holds. It counts for the card, the ring and "2 glasses" in the text box. */
export const glassOf = (rows: Tables): number => settingsOf(rows, 'food').glass
