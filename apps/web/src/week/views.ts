import { anytimeOn, blocksOn, linesOf, type Block, type Day, type Line, type Tables } from '@lifemaxxxing/core'

/** The same thing can stand on several days, so its day belongs to its name. */
export const blockKey = (day: Day, id: string) => `${day}/${id}`
export const idOfKey = (key: string) => key.slice(key.indexOf('/') + 1)
export const dayOfKey = (key: string) => key.slice(0, key.indexOf('/'))
/** The block or chip that something belongs to. */
export const boxOf = (target: EventTarget | null) => (target as Element | null)?.closest<HTMLElement>('[data-block]') ?? null

/** The things in the tray have no day. */
export const TRAY = ''

export interface DayView {
  day: Day
  blocks: readonly Block[]
  /** What a filter leaves out. Its place is still taken, so nobody plans something on top of it. */
  shapes: readonly Block[]
  anytime: readonly Line[]
  /** Where what is in the hand would land: between the hours, or above them. */
  slot?: Block | undefined
  chip?: Line | undefined
}

export function viewOf(rows: Tables, day: Day, isIn: (line: Line) => boolean): DayView {
  const lines = linesOf(rows, day)
  const { yes: blocks = [], no: shapes = [] } = Object.groupBy(blocksOn(rows, lines), ({ line }) => (isIn(line) ? 'yes' : 'no'))
  return { day, blocks, shapes, anytime: anytimeOn(lines).filter(isIn) }
}

/** The day while something is held over it. The others make room, and the original stays where it is. */
export function viewWith(now: DayView, after: DayView, id: string): DayView {
  const later = new Map(after.blocks.map((block) => [block.line.id, block]))
  return {
    day: now.day,
    blocks: now.blocks.map((block) => (block.line.id === id ? block : (later.get(block.line.id) ?? block))),
    shapes: after.shapes,
    anytime: now.anytime,
    slot: later.get(id),
    chip: after.anytime.find((line) => line.id === id),
  }
}
