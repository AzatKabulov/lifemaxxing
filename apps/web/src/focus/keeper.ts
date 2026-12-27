import { countRounds, currentRound, dueRounds, roundAt, type RoundNow, type World } from '@lifemaxxing/core'
import type { Store } from '@lifemaxxing/data'
import { endWords, focusWords } from './words.ts'

const MINUTE = 60_000
/** Up to so long after the end somebody was there for it. Later, the laptop was asleep or closed. */
const LATE = 1.5 * MINUTE

interface Keeping {
  isHidden: () => boolean
  /** Says it with a sound. */
  ring: () => void
  say: (text: string, undo?: () => void) => void
  /** Stands in the tab of the browser while something runs. Null: its usual name. */
  name: (words: string | null) => void
  /** How long a hidden page waits at an end, so that one that somebody sees goes first. */
  wait?: number
  /** How often it looks by itself. A laptop that slept may have slept through the end. */
  every?: number
}

/** The planner as it is right now. Nothing before its rows are there. */
function worldOf(store: Store): World | undefined {
  const seen: World[] = []
  store.quietly((world) => {
    seen.push(world)
    return []
  })
  return seen[0]
}

/** "Focus until 14:25" */
function nameOf(world: World, { is, left }: RoundNow): string {
  if (is === 'paused') return 'Focus paused'
  return `${is === 'break' ? 'Break' : 'Focus'} until ${endWords(world, left)}`
}

/**
 * Counts every round when its work is over: on the second when the page is open, also behind other windows, and
 * otherwise at the next visit. It only needs the end that the round has stored, so nothing has to run until then.
 */
export function focusKeeper({ isHidden, ring, say, name, wait = 1000, every = MINUTE }: Keeping) {
  let isRunning = false
  let wake: (() => void) | undefined

  return {
    /** Something runs. Then a hidden page has to hear when another tab stops it. */
    isRunning: () => isRunning,
    /** Somebody comes back to the page. */
    wake: () => wake?.(),

    tieTo(store: Store): () => void {
      let isOff = false
      let isPlanned = false
      let alarm: ReturnType<typeof setTimeout> | undefined
      let alarmAt: number | null = null
      /** The break that this page has seen, and its end. */
      let rest: { id: string; until: number } | null = null
      /** Each one is tried once. If the server says no, it would go on forever. */
      const tried = new Set<string>()
      /** The news of an end are asked for once. */
      let asked = 0
      /** What nobody could read yet. */
      let unsaid: (() => void) | null = null

      const tell = (text: string, undo?: () => void) => {
        unsaid = () => say(text, undo)
      }

      /**
       * One timer up to the next end. It is only set again when that end moves: a browser slows a hidden page down
       * when one timer always starts the next.
       */
      const setAlarm = (at: number | null, time: number) => {
        if (at === alarmAt) return
        clearTimeout(alarm)
        alarmAt = at
        if (at === null) return
        alarm = setTimeout(() => {
          alarmAt = null
          if (isHidden()) alarm = setTimeout(look, wait)
          else look()
        }, at - time)
      }

      function count(world: World, time: number) {
        const due = dueRounds(world).filter(({ id }) => !tried.has(id))
        if (due.length === 0) return
        const end = Math.max(...due.map(({ ends_at }) => Date.parse(ends_at)))
        const isLate = time - end > LATE
        const { loadedAt, failed } = store.read()
        // It may have been stopped on another laptop. Without a connection, what is known here has to do.
        if (isLate && failed === 0 && (loadedAt ?? 0) < end) {
          if (asked !== end) store.wake()
          asked = end
          return
        }
        for (const { id } of due) tried.add(id)
        const step = store.act(countRounds, focusWords(world.rows, due))
        if (!isLate) ring()
        if (step) tell(focusWords(world.rows, due), () => void store.undo(step))
      }

      function endBreak(world: World, time: number) {
        if (!rest || time < rest.until) return
        const { id, until } = rest
        rest = null
        const round = world.rows.focus_sessions.get(id)
        if (!round || round.deleted_at || round.stopped_at || time - until > LATE) return
        ring()
        tell('The break is over.')
      }

      function look() {
        isPlanned = false
        const world = isOff ? undefined : worldOf(store)
        if (!world) return
        const time = world.now.getTime()
        count(world, time)
        endBreak(world, time)

        const round = currentRound(world)
        const stands = round && roundAt(round, world.now)
        isRunning = stands !== undefined
        if (round && stands?.is === 'break') rest = { id: round.id, until: time + stands.left }
        setAlarm(stands && stands.is !== 'paused' ? time + stands.left : null, time)
        name(stands ? nameOf(world, stands) : null)

        if (unsaid && !isHidden()) {
          unsaid()
          unsaid = null
        }
      }

      const later = () => {
        if (isPlanned) return
        isPlanned = true
        queueMicrotask(look)
      }
      wake = look
      later()
      const clock = setInterval(look, every)
      const stop = store.subscribe(later)
      return () => {
        isOff = true
        stop()
        clearTimeout(alarm)
        clearInterval(clock)
        name(null)
      }
    },
  }
}
