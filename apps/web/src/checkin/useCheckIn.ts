import {
  beginCheckIn,
  dayRowOf,
  standOf,
  todayOf,
  type CheckIn,
  type Day,
  type Stand,
  type World,
} from '@lifemaxxxing/core'
import type { Store } from '@lifemaxxxing/data'
import { useCallback, useEffect, useRef, useState, type FC } from 'react'
import { isCovered } from '../parts/Layer.tsx'
import { say } from '../parts/messages.ts'
import { useAct } from '../planner/useAct.ts'
import { usePlanner, usePlannerState } from '../planner/usePlanner.ts'
import { fetchView, type CheckInProps } from './checkIn.ts'

/** What is open in this tab, so that a reload goes on there. */
const KEPT = 'check-in'
/** The big thing that is being typed, for the same reason. */
export const WORDS = 'check-in-words'
/** The day on which the morning one came by itself on this laptop. */
const CAME = 'check-in-came'
/** News of the server that are not older than this are new enough. */
const FRESH = 30_000
const LONGEST_WAIT = 3000
/** After this long without mouse and keys, the owner is back. */
const REST = 30 * 60_000

/** Here the evening is finished already, by this tab. */
export const LAST = 'score'

interface Place {
  day: Day
  which: CheckIn
  step: string | null
}
interface Kept extends Place {
  /** When it was used last. */
  at: number
}

/** It ends with its day. Only an evening that goes on past four may be finished, but it doesn't wait until the next morning. */
const isOver = (world: World, { day, which, at }: Kept): boolean =>
  day !== todayOf({ ...world, now: new Date() }) && (which === 'morning' || Date.now() - at > REST)

const isFinished = ({ rows }: World, { day, which }: Place): boolean => {
  const row = dayRowOf(rows, day)
  return Boolean(row?.[`${which}_at`] && !row[`${which}_skipped`])
}

function hasNews(planner: Store): boolean {
  const { loadedAt } = planner.read()
  return loadedAt !== null && Date.now() - loadedAt <= FRESH
}

function recall(world: World): Kept | null {
  const kept = JSON.parse(sessionStorage.getItem(KEPT) ?? 'null') as Kept | null
  // The score is looked at after the end, so there it goes on until "Good night".
  return kept && !isOver(world, kept) && (kept.step === LAST || !isFinished(world, kept)) ? kept : null
}

export interface Opened extends Kept {
  View: FC<CheckInProps>
}

export interface CheckIns {
  /** How it is with both of them today. */
  stands: Record<CheckIn, Stand>
  opened: Opened | null
  open: (which: CheckIn) => void
  /** "Not today" */
  putOff: (which: CheckIn) => void
  go: (step: string) => void
  leave: () => void
}

/**
 * When the check-ins come and go. The morning one opens by itself, once a day and never in the middle of a click.
 * `isToday`: Today is open, with today on it.
 */
export function useCheckIn(world: World, isToday: boolean): CheckIns {
  const planner = usePlanner()
  const { tell } = useAct()
  const isThere = usePlannerState(({ rows }) => rows !== null)
  const [opened, setOpened] = useState<Opened | null>(null)

  const put = useCallback((next: (Place & Pick<Opened, 'View'>) | null) => {
    const at = Date.now()
    setOpened(next && { ...next, at })
    if (next) sessionStorage.setItem(KEPT, JSON.stringify({ day: next.day, which: next.which, step: next.step, at }))
    else sessionStorage.removeItem(KEPT)
  }, [])

  /**
   * "Begun" never replaces "finished": the rows here can be old, so it is only written when the news are there.
   * Until then it waits here, also when the check-in is left. Without a connection there is nothing to wait for.
   */
  const unwritten = useRef<Place | null>(null)
  const write = useCallback(() => {
    const place = unwritten.current
    if (!place || (!hasNews(planner) && navigator.onLine)) return
    unwritten.current = null
    planner.quietly((now) => beginCheckIn(now, place))
  }, [planner])
  useEffect(() => planner.subscribe(write), [planner, write])
  const begin = useCallback(
    (place: Place) => {
      unwritten.current = place
      write()
    },
    [write],
  )

  const show = useCallback(
    async (place: Place, isAsked = false) => {
      try {
        const View = await fetchView(place.which)
        if (!isCovered()) put({ ...place, View })
      } catch {
        // It stays there as a button.
        if (isAsked) say('The check-in could not be loaded. Check your internet.')
      }
    },
    [put],
  )

  const latest = useRef({ world, opened, isToday })
  useEffect(() => {
    latest.current = { world, opened, isToday }
  })

  useEffect(() => {
    if (!isThere) return
    const page = new AbortController()
    const { signal } = page
    let stopLooking = () => {}

    /** Opens the morning check-in, as soon as it is sure that it was not done on another laptop. */
    const look = () => {
      stopLooking()
      const looking = new AbortController()
      let isLate = false
      const open = () => {
        if (!isLate && !hasNews(planner)) return
        stopLooking()
        if (document.hidden || isCovered() || !latest.current.isToday) return
        const now = { ...latest.current.world, rows: planner.read().rows!, now: new Date() }
        if (standOf(now, 'morning') !== 'opens') return
        const place: Place = { day: todayOf(now), which: 'morning', step: null }
        begin(place)
        if (localStorage.getItem(CAME) === place.day) return
        localStorage.setItem(CAME, place.day)
        void show(place)
      }
      const timer = setTimeout(() => {
        isLate = true
        open()
      }, LONGEST_WAIT)
      const unsubscribe = planner.subscribe(open)
      stopLooking = () => {
        clearTimeout(timer)
        unsubscribe()
        looking.abort()
      }
      // Somebody is doing something already. Then it only waits as a button.
      for (const type of ['pointerdown', 'keydown']) {
        window.addEventListener(type, () => stopLooking(), { signal: looking.signal, capture: true })
      }
      if (planner.read().loadedAt !== null) planner.wake()
      open()
    }

    const back = () => {
      const { world: now, opened: old } = latest.current
      // One that was forgotten in the evening doesn't stand in the way of a new day.
      if (old && isOver(now, old)) put(null)
      look()
    }
    let movedAt = Date.now()
    const onMove = ({ type }: Event) => {
      const isBack = Date.now() - movedAt > REST
      movedAt = Date.now()
      if (isBack && type === 'pointermove') back()
    }
    for (const type of ['pointermove', 'pointerdown', 'keydown']) window.addEventListener(type, onMove, { signal, passive: true })
    document.addEventListener('visibilitychange', () => (document.hidden ? stopLooking() : back()), { signal })

    const kept = recall(latest.current.world)
    if (kept && latest.current.isToday) {
      begin(kept)
      void show(kept)
    } else look()

    const idle = setTimeout(() => {
      for (const which of ['morning', 'evening'] as const) fetchView(which).catch(() => {})
    }, 1500)
    return () => {
      stopLooking()
      page.abort()
      clearTimeout(idle)
    }
  }, [begin, isThere, planner, put, show])

  // Another tab or laptop has finished it. What is being typed here is not taken away.
  const isDone = opened !== null && isFinished(world, opened)
  useEffect(() => {
    if (!isDone) return
    const field = document.activeElement
    const isField = field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement
    const isTyping = isField && field.closest('.checkin') && field.value !== ''
    if (latest.current.opened?.step !== LAST && !isTyping && !sessionStorage.getItem(WORDS)) put(null)
  }, [isDone, put])

  return {
    stands: { morning: standOf(world, 'morning'), evening: standOf(world, 'evening') },
    opened,
    open(which) {
      const place = { day: todayOf(world), which, step: null }
      planner.wake()
      begin(place)
      void show(place, true)
    },
    putOff: (which) =>
      void tell('Check-in left out for today', (now) => beginCheckIn(now, { which, day: todayOf(now) })),
    go: (step) => opened && put({ ...opened, step }),
    leave: () => put(null),
  }
}
