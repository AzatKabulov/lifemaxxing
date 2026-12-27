import { anytimeOn, blocksOn, linesOf, type Block, type Day, type Line, type Tables } from '@lifemaxxing/core'

/** The same thing can stand on several days, so its day belongs to its name. */
export const blockKey = (day: Day, id: string) => `${day}/${id}`
export const idOfKey = (key: string) => key.slice(key.indexOf('/') + 1)
export const dayOfKey = (key: string) => key.slice(0, key.indexOf('/'))
/** The block or chip that something belongs to. */
export const boxOf = (target: EventTarget | null) => (target as Element | null)?.closest<HTMLElement>('[data-block]') ?? null

export interface DayView {
  day: Day
  blocks: readonly Block[]
  anytime: readonly Line[]
  /** Where what is in the hand would land: between the hours, or above them. */
  slot?: Block | undefined
  chip?: Line | undefined
}

export function viewOf(rows: Tables, day: Day): DayView {
  const lines = linesOf(rows, day)
  return { day, blocks: blocksOn(rows, lines), anytime: anytimeOn(lines) }
}

/** The day while something is held over it. The others make room, and the original stays where it is. */
export function viewWith(now: DayView, after: DayView, id: string): DayView {
  const later = new Map(after.blocks.map((block) => [block.line.id, block]))
  return {
    day: now.day,
    blocks: now.blocks.map((block) => (block.line.id === id ? block : (later.get(block.line.id) ?? block))),
    anytime: now.anytime,
    slot: later.get(id),
    chip: after.anytime.find((line) => line.id === id),
  }
}
