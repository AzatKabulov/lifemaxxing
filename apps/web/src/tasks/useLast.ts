import { useEffect, useRef } from 'react'

/** For words that still stand in a field when it goes away: a sheet that closes takes its fields along, and they don't lose the keys first. */
export function useLast(keep: () => void) {
  const latest = useRef(keep)
  useEffect(() => {
    latest.current = keep
  })
  useEffect(() => () => latest.current(), [])
}
