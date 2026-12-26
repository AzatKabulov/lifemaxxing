import {
  beginCheckIn,
  dayRowOf,
  standOf,
  todayOf,
  type CheckIn,
  type Day,
  type Stand,
  type World,
} from '@lifemaxxing/core'
import { useCallback, useEffect, useRef, useState, type FC } from 'react'
import { isCovered } from '../parts/Layer.tsx'
import { say } from '../parts/messages.ts'
import { useAct } from '../planner/useAct.ts'
import { usePlanner, usePlannerState } from '../planner/usePlanner.ts'
import { fetchView, type CheckInProps } from './checkIn.ts'

/** What is open in this tab, so that a reload goes on there. */
const KEPT = 'check-in'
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

function recall(world: World): Kept | null {
  const kept = JSON.parse(sessionStorage.getItem(KEPT) ?? 'null') as Kept | null
  return kept && !isOver(world, kept) && !isFinished(world, kept) ? kept : null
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
        const { loadedAt } = planner.read()
        if (!isLate && (loadedAt === null || Date.now() - loadedAt > FRESH)) return
        stopLooking()
        if (document.hidden || isCovered() || !latest.current.isToday) return
        let day = ''
        const begun = planner.quietly((now) => {
          day = todayOf(now)
          return standOf(now, 'morning') === 'opens' ? beginCheckIn(now, { which: 'morning', day }) : []
        })
        if (begun) void show({ day, which: 'morning', step: null })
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
    if (kept && latest.current.isToday) void show(kept)
    else look()

    const idle = setTimeout(() => {
      for (const which of ['morning', 'evening'] as const) fetchView(which).catch(() => {})
    }, 1500)
    return () => {
      stopLooking()
      page.abort()
      clearTimeout(idle)
    }
  }, [isThere, planner, put, show])

  // Another tab or laptop has finished it. What was just typed here is not taken away.
  const isDone = opened !== null && isFinished(world, opened)
  useEffect(() => {
    if (!isDone) return
    const isTyping = document.activeElement?.matches('input, textarea') && document.activeElement.closest('.checkin')
    if (latest.current.opened?.step !== LAST && !isTyping) put(null)
  }, [isDone, put])

  return {
    stands: { morning: standOf(world, 'morning'), evening: standOf(world, 'evening') },
    opened,
    open(which) {
      const day = todayOf(world)
      planner.quietly((now) => beginCheckIn(now, { which, day }))
      void show({ day, which, step: null }, true)
    },
    putOff: (which) =>
      void tell('Check-in left out for today', (now) => beginCheckIn(now, { which, day: todayOf(now) })),
    go: (step) => opened && put({ ...opened, step }),
    leave: () => put(null),
  }
}
