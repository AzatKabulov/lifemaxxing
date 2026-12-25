import { useEffect, useRef, useState } from 'react'

interface Resting<Value> {
  /** What it belongs to, like the day. When another one opens, the value is saved for the one before. */
  id?: string | undefined
  save: (value: Value) => void
}

/** Nothing has moved for this long: then it rests. (ms) */
const REST_WAIT = 700

/**
 * For a number that changes many times in a second: while a button is held, a handle is pulled or a key is pressed
 * again and again. All of that is shown at once, but it is saved as one step, when it rests.
 */
export function useRest<Value>({ id = '', save }: Resting<Value>) {
  const [moved, setMoved] = useState<{ id: string; value: Value } | null>(null)
  /** It keeps the `save` of its own day. */
  const waiting = useRef<{ id: string; value: Value; save: (value: Value) => void } | null>(null)
  const timer = useRef(0)

  const drop = () => {
    clearTimeout(timer.current)
    waiting.current = null
    setMoved(null)
  }
  const rest = () => {
    const last = waiting.current
    drop()
    last?.save(last.value)
  }
  /** A value that is `held` waits until `rest` is called. The next one is worked out from the one before. */
  const move = (next: (before: Value | null) => Value, isHeld = false) => {
    clearTimeout(timer.current)
    const value = next(waiting.current?.id === id ? waiting.current.value : null)
    waiting.current = { id, value, save }
    setMoved({ id, value })
    if (!isHeld) timer.current = window.setTimeout(rest, REST_WAIT)
  }

  const latest = useRef(rest)
  useEffect(() => {
    latest.current = rest
  })
  // Another day, another page, or the laptop is closed.
  useEffect(
    () => () => {
      if (waiting.current?.id === id) latest.current()
    },
    [id],
  )
  useEffect(() => {
    const onHide = () => {
      if (document.hidden) latest.current()
    }
    document.addEventListener('visibilitychange', onHide)
    return () => document.removeEventListener('visibilitychange', onHide)
  }, [])

  return { moved: moved?.id === id ? moved.value : null, move, rest, drop }
}
