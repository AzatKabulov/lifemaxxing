import { useCallback, useEffect, useLayoutEffect, useRef, type RefObject } from 'react'

/**
 * For a box that doesn't get lower while things inside it come and go, so nothing around it moves away from the mouse.
 * It fits again when its width changes, or when there are fewer things in it than before. What is only tried out,
 * like another place for a line, is forgotten afterwards.
 */
export function useSteady<Box extends HTMLElement>(count: number, isTrying: boolean): RefObject<Box | null> {
  const box = useRef<Box>(null)
  const most = useRef(0)
  const before = useRef(count)
  /** What `most` was before something was tried out. */
  const kept = useRef<number | null>(null)

  const fit = useCallback((again: boolean) => {
    if (!box.current) return
    // Not `offsetHeight`: it is rounded, and then the cards below still move by half a pixel.
    const height = Array.from(box.current.children).reduce((sum, child) => sum + Number.parseFloat(getComputedStyle(child).height), 0)
    // The browser counts in 64ths of a pixel, and the text of a height leaves out the last digits.
    const whole = Math.ceil(height * 64) / 64
    most.current = again ? whole : Math.max(most.current, whole)
    box.current.style.minHeight = `${most.current}px`
  }, [])

  useLayoutEffect(() => {
    if (count < before.current) fit(true)
    before.current = count
  }, [count, fit])

  useLayoutEffect(() => {
    if (isTrying) kept.current = most.current
    else if (kept.current !== null) {
      most.current = kept.current
      kept.current = null
      fit(false)
    }
  }, [isTrying, fit])

  useEffect(() => {
    const element = box.current
    if (!element) return
    let width = 0
    const watcher = new ResizeObserver(() => {
      const now = element.clientWidth
      fit(now !== width)
      width = now
    })
    for (const child of element.children) watcher.observe(child)
    return () => watcher.disconnect()
  }, [fit])

  return box
}
