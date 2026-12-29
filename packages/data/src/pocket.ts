import type { Step } from './disk.ts'

/**
 * A page that is being closed can still begin to write into the browser's database, but Safari doesn't finish that.
 * `localStorage` is done at once. So every step also waits here until the database really has it.
 */
export interface Pocket {
  put: (step: Step) => void
  /** What a page left behind, the oldest first. */
  read: () => Step[]
  drop: (id: string) => void
  /** Whether another tab took out what this one has put in or read: it goes on with that step, or has sent it already. */
  isTaken: (id: string) => boolean
  clear: () => void
}

interface Kept {
  step: Step
  /** Two steps can come within one millisecond, so they are counted too. */
  at: [time: number, count: number]
}

const PLACE = '-step-'

/** Whether something under this name in `localStorage` is a step in a pocket. */
export const isInPocket = (name: string | null): boolean => Boolean(name?.startsWith('lifemaxxxing-') && name.includes(PLACE))

/** Each step lies under a name of its own, so two tabs never write over each other. */
export function openPocket(userId: string, storage: Storage | undefined): Pocket {
  const start = `lifemaxxxing-${userId}${PLACE}`
  let count = 0
  /** What this tab has put in or read, and not dropped. */
  const seen = new Set<string>()

  const names = () =>
    Array.from({ length: storage?.length ?? 0 }, (_, i) => storage?.key(i) ?? '').filter((name) => name.startsWith(start))
  const open = (name: string): Kept[] => {
    try {
      return [JSON.parse(storage?.getItem(name) ?? '') as Kept]
    } catch {
      return []
    }
  }

  return {
    put(step) {
      count += 1
      try {
        storage?.setItem(start + step.id, JSON.stringify({ step, at: [Date.now(), count] } satisfies Kept))
        seen.add(step.id)
      } catch {
        // It is full. The database gets the step anyway, only not at once.
      }
    },
    read() {
      const steps = names()
        .flatMap(open)
        .toSorted((a, b) => a.at[0] - b.at[0] || a.at[1] - b.at[1])
        .map(({ step }) => step)
      for (const { id } of steps) seen.add(id)
      return steps
    },
    drop(id) {
      seen.delete(id)
      storage?.removeItem(start + id)
    },
    isTaken: (id) => seen.has(id) && storage?.getItem(start + id) === null,
    clear() {
      seen.clear()
      for (const name of names()) storage?.removeItem(name)
    },
  }
}
