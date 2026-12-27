import { clockWords, minutesOfDay, type FocusSession, type Tables, type World } from '@lifemaxxing/core'

export const minutesWords = (minutes: number): string => (minutes === 1 ? '1 focus minute' : `${minutes} focus minutes`)

/** What a round is for, or undefined: then it is simply focus. */
export const taskOf = (rows: Tables, { item_id }: Pick<FocusSession, 'item_id'>): string | undefined => {
  const item = rows.items.get(item_id ?? '')
  return item?.deleted_at ? undefined : item?.title
}

/** What was counted: "Deep work: 25 focus minutes" */
export function focusWords(rows: Tables, rounds: readonly FocusSession[]): string {
  const minutes = minutesWords(rounds.reduce((sum, { work_min }) => sum + work_min, 0))
  if (rounds.length > 1) return `${rounds.length} rounds: ${minutes}`
  const title = rounds[0] && taskOf(rows, rounds[0])
  return title ? `${title}: ${minutes}` : minutes
}

/** When it ends: "14:25" */
export const endWords = (world: World, left: number): string =>
  clockWords(world.rows, minutesOfDay(new Date(world.now.getTime() + left), world.timezone))
