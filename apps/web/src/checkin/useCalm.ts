import { useEffect, useRef, useState } from 'react'
import { restsFor } from '../planner/hands.ts'

/** So long nobody has touched anything. */
const CALM = 5000
/** What was there a moment ago comes back at once, so Undo can be seen. */
const REMEMBERS = 10_000

const waitFor = () => Math.max(0, CALM - restsFor())

/**
 * For something that pushes the page down. It never comes under a hand that is about to click:
 * only at once when the page is new, or after a moment without mouse and keys.
 */
export function useCalm(isWanted: boolean): boolean {
  const [isCalm, setCalm] = useState(() => isWanted && waitFor() === 0)
  const goneAt = useRef(-Infinity)
  useEffect(() => {
    if (!isWanted) return
    let timer = 0
    const check = () => {
      const wait = performance.now() - goneAt.current < REMEMBERS ? 0 : waitFor()
      if (wait === 0) setCalm(true)
      else timer = window.setTimeout(check, wait)
    }
    check()
    return () => {
      clearTimeout(timer)
      setCalm((was) => {
        if (was) goneAt.current = performance.now()
        return false
      })
    }
  }, [isWanted])
  return isWanted && isCalm
}
