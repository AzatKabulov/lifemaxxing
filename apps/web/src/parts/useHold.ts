import { useEffect, useRef, type MouseEvent, type PointerEvent } from 'react'

const FIRST_WAIT = 350
const SLOWEST = 180
const FASTEST = 40

/** How long to wait before repeat number `n`: first a moment, then faster and faster. */
export const holdWait = (n: number): number => (n === 0 ? FIRST_WAIT : Math.max(FASTEST, Math.round(SLOWEST * 0.88 ** (n - 1))))

/**
 * Counts once on every press, and goes on counting while the button is held.
 * `onRest` is called when a press ends, so that a long hold can be saved as one change.
 */
export function useHold(onStep: () => void, onRest?: () => void) {
  const timer = useRef(0)
  const latest = useRef({ onStep, onRest })
  useEffect(() => {
    latest.current = { onStep, onRest }
  })

  const stop = () => {
    if (!timer.current) return
    clearTimeout(timer.current)
    timer.current = 0
    latest.current.onRest?.()
  }
  useEffect(() => () => clearTimeout(timer.current), [])

  const start = (event: PointerEvent<HTMLElement>) => {
    if (event.button !== 0) return
    event.currentTarget.setPointerCapture(event.pointerId)
    clearTimeout(timer.current)
    latest.current.onStep()
    let n = 0
    const again = () => {
      timer.current = window.setTimeout(() => {
        latest.current.onStep()
        n += 1
        again()
      }, holdWait(n))
    }
    again()
  }

  return {
    onPointerDown: start,
    onPointerUp: stop,
    onPointerCancel: stop,
    onLostPointerCapture: stop,
    // A click without a pointer comes from the keyboard or a screen reader.
    onClick: (event: MouseEvent<HTMLElement>) => {
      if (event.detail !== 0) return
      latest.current.onStep()
      latest.current.onRest?.()
    },
  }
}
