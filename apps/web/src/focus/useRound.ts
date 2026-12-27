import { currentRound, lastRound, roundAt, type FocusSession, type RoundNow, type World } from '@lifemaxxing/core'
import { useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { burst } from '../look/effects.ts'

const SECOND = 1000
/** Only an end that was just seen is celebrated, not one from an hour ago. */
const JUST = 2 * SECOND

const readClock = () => new Date()
const NOTHING: RoundNow = { is: 'over', left: 0, part: 0 }

/**
 * How the round stands, again at every full second. It asks the clock each time, so it can't drift, and it rests while
 * nobody can see the ring.
 */
export function useRound(world: World): { ring: React.RefObject<HTMLDivElement | null>; round: FocusSession | undefined; stands: RoundNow } {
  const ring = useRef<HTMLDivElement>(null)
  const round = useMemo(() => currentRound(world) ?? lastRound(world.rows), [world])
  const [now, look] = useReducer(readClock, undefined, readClock)
  const [seen, setSeen] = useState(round)
  if (seen !== round) {
    setSeen(round)
    look()
  }

  useEffect(() => {
    const box = ring.current
    if (!box || !round) return
    let timer = 0
    let isSeen = false
    const tick = () => {
      look()
      const { is, left } = roundAt(round, readClock())
      if (is === 'work' || is === 'break') timer = window.setTimeout(tick, (left % SECOND || SECOND) + 5)
    }
    const follow = () => {
      clearTimeout(timer)
      if (isSeen && !document.hidden) tick()
    }
    const watcher = new IntersectionObserver(
      (entries) => {
        isSeen = entries.at(-1)!.isIntersecting
        follow()
      },
      { rootMargin: '25%' },
    )
    watcher.observe(box)
    document.addEventListener('visibilitychange', follow)
    return () => {
      clearTimeout(timer)
      watcher.disconnect()
      document.removeEventListener('visibilitychange', follow)
    }
  }, [round])

  const stands = round ? roundAt(round, now) : NOTHING
  const { is } = stands
  const worked = useRef<string | null>(null)
  useEffect(() => {
    const isDone = round && worked.current === round.id && !round.stopped_at && (is === 'break' || is === 'over')
    if (isDone && ring.current && Date.now() - Date.parse(round.ends_at) < JUST) burst(ring.current, 16)
    worked.current = round && is === 'work' ? round.id : null
  }, [round, is])

  return { ring, round, stands }
}
