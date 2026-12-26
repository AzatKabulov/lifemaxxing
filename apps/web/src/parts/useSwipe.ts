import type { MotionValue } from 'motion/react'
import { useEffect, useLayoutEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react'
import { isDrag } from './useDrag.ts'

/** The speed of a hand is taken over this time, because it slows down while it lets go. (ms) */
const LAST = 100

interface SwipeActs {
  /** It is this far from its place. (px) */
  pull: (far: number) => void
  /** Let go there, with this speed. Both are 0 when the hand was taken away from it. (px, px/s) */
  letGo: (far: number, speed: number) => void
}

/**
 * Something that can be pulled to the left and to the right, and caught again while it still moves.
 * Every move of the hand counts, also when a busy browser draws nothing in between.
 */
export function useSwipe(x: MotionValue<number>, isOn: boolean, acts: SwipeActs) {
  /** Takes it out of the hand. */
  const end = useRef(() => {})
  const latest = useRef(acts)
  useLayoutEffect(() => {
    latest.current = acts
  })
  useEffect(() => {
    if (!isOn) end.current()
  }, [isOn])
  // Before anything is drawn again: the hand can move on right after the card has left the page.
  useLayoutEffect(() => () => end.current(), [])

  return (press: ReactPointerEvent<HTMLElement>) => {
    if (!isOn || press.button !== 0 || !press.isPrimary) return
    end.current()
    const { pointerId, timeStamp, clientX } = press
    const holder = press.currentTarget.parentElement!
    x.stop()
    const from = clientX - x.get()
    const path = [{ at: x.get(), time: timeStamp }]
    const ears = new AbortController()

    const letGo = (speed: number | null) => {
      if (ears.signal.aborted) return
      ears.abort()
      latest.current.letGo(speed === null ? 0 : x.get(), speed ?? 0)
    }
    end.current = () => letGo(null)

    const follow = ({ clientX: now, timeStamp: time }: PointerEvent) => {
      // From here on this pointer belongs to the box around it, so letting go is no click on it.
      if (isDrag(Math.abs(now - clientX), time - timeStamp)) holder.setPointerCapture(pointerId)
      x.set(now - from)
      path.push({ at: now - from, time })
      latest.current.pull(now - from)
    }
    const hear = (type: 'pointermove' | 'pointerup' | 'pointercancel', then: (event: PointerEvent) => void) =>
      window.addEventListener(type, (event) => event.pointerId === pointerId && then(event), { signal: ears.signal, capture: true })

    hear('pointermove', follow)
    hear('pointerup', (event) => {
      follow(event)
      const [first, last] = [path.find(({ time }) => event.timeStamp - time <= LAST)!, path.at(-1)!]
      letGo(((last.at - first.at) / Math.max(1, last.time - first.time)) * 1000)
    })
    hear('pointercancel', () => letGo(null))
  }
}
