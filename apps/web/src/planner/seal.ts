import { sealDays, todayOf, type Change, type Day, type Tables } from '@lifemaxxxing/core'
import type { Store } from '@lifemaxxxing/data'

const WAIT = 1000
const MINUTE = 60_000

/** What a seal writes into the row of its day. */
const SEAL = new Set(['score', 'facts', 'sealed_at'])

const isSeal = (changes: readonly Change[]): boolean =>
  changes.every((change) => change.table === 'days' && (change.op === 'add' || Object.keys(change.after).every((name) => SEAL.has(name))))

interface Keeping {
  isHidden: () => boolean
  /** Somebody types or drags. With two years of days, sealing would make that stop for a moment. */
  isBusy: () => boolean
  /** How long nothing may have changed before it looks. */
  wait?: number
  /** How often it looks whether a new day has begun. */
  every?: number
}

/**
 * Gives every day that is over its seal, however long ago it was, and once more when something of it was changed.
 * The owner never notices, and Undo doesn't touch it.
 */
export function sealKeeper({ isHidden, isBusy, wait = WAIT, every = MINUTE }: Keeping) {
  let isOff = false

  return {
    /** Was that a seal? Then it stops for this visit, or it would try the same again and again. */
    refused(changes: readonly Change[]): boolean {
      const isMine = isSeal(changes)
      isOff ||= isMine
      return isMine
    },

    tieTo(store: Store): () => void {
      let timer: ReturnType<typeof setTimeout> | undefined
      let seen: { rows: Tables; today: Day } | null = null

      const later = () => {
        clearTimeout(timer)
        timer = setTimeout(look, wait)
      }
      function look() {
        // The copy in the browser can be a week old. Sealed from that, the days would have wrong numbers.
        if (isOff || isHidden() || store.read().loadedAt === null) return
        if (isBusy()) return later()
        // Its own change is news too, so it goes on until there is nothing left to seal.
        store.quietly((world) => {
          const today = todayOf(world)
          if (seen?.rows === world.rows && seen.today === today) return []
          seen = { rows: world.rows, today }
          return sealDays(world)
        })
      }
      later()
      const clock = setInterval(look, every)
      const stop = store.subscribe(later)
      return () => {
        stop()
        clearTimeout(timer)
        clearInterval(clock)
      }
    },
  }
}
