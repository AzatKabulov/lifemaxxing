import { breathAt, goOnCalm, logCalm, pauseCalm, spentOn, startCalm, wholeMinutes, type Calm } from '@lifemaxxxing/core'
import type { Step } from '@lifemaxxxing/data'
import { useEffect, useRef, useState } from 'react'
import { play } from '../look/sounds.ts'
import { useAct } from '../planner/useAct.ts'
import { usePlanner } from '../planner/usePlanner.ts'

/**
 * An exercise of slow breathing. It only looks at the clock when something happens: the breath turns around, a minute
 * is full, or the tab is hidden. Every whole minute is written down at once, so closing the page loses nothing.
 */
export function useBreathing() {
  const { act } = useAct()
  const planner = usePlanner()
  const [calm, setCalm] = useState<Calm | null>(null)
  const [now, setNow] = useState(() => new Date())
  /** It ran to its end, and nothing has happened since. */
  const [isDone, setDone] = useState(false)
  const kept = useRef<{ minutes: number; step: Step | null }>({ minutes: 0, step: null })

  /** The whole exercise is one step for Undo, however often it was written down. */
  const keep = (running: Calm, at: Date) => {
    const minutes = wholeMinutes(spentOn(running, at))
    if (minutes <= kept.current.minutes) return
    if (kept.current.step) planner.undo(kept.current.step)
    const words = minutes === 1 ? '1 calm minute' : `${minutes} calm minutes`
    kept.current = { minutes, step: act(words, (world) => logCalm(world, { startedAt: running.startedAt, minutes })) }
  }

  const look = () => {
    if (!calm) return
    const at = new Date()
    keep(calm, at)
    setNow(at)
    if (spentOn(calm, at) < calm.length) return
    play('done')
    setCalm(null)
    setDone(true)
  }
  const latest = useRef(look)
  useEffect(() => {
    latest.current = look
  })

  // A breath turns around every 4 and 6 seconds, so it also does at every full minute and at the end.
  useEffect(() => {
    if (!calm?.since) return
    const timer = setTimeout(() => latest.current(), breathAt(spentOn(calm, now)).left)
    return () => clearTimeout(timer)
  }, [calm, now])

  const isRunning = calm !== null
  useEffect(() => {
    if (!isRunning) return
    const onHide = () => {
      if (document.hidden) latest.current()
      const at = new Date()
      setNow(at)
      setCalm((old) => old && (document.hidden ? pauseCalm(old, at) : goOnCalm(old, at)))
    }
    document.addEventListener('visibilitychange', onHide)
    return () => document.removeEventListener('visibilitychange', onHide)
  }, [isRunning])

  return {
    calm,
    /** How much of it is done, as of the last time something happened. (ms) */
    spent: calm ? spentOn(calm, now) : 0,
    isDone,
    start: (minutes: number) => {
      const at = new Date()
      kept.current = { minutes: 0, step: null }
      setNow(at)
      setDone(false)
      setCalm(startCalm(at, minutes))
    },
    /** The whole minutes up to now are kept already. */
    stop: () => {
      look()
      setCalm(null)
    },
  }
}
