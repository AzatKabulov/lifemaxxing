import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'

/** So much more than the window shows is drawn above and below it. A quick wheel never gets ahead of that. (rem) */
const EXTRA = 45
/** The rows in sight change in steps, so not every little move draws them again. (rem) */
const STEP = 15
/** Before anything was measured: more than any window shows. (rem) */
const FIRST = 120

interface Tall {
  key: string
  /** In rem. */
  height: number
}

const remNow = () => Number.parseFloat(getComputedStyle(document.documentElement).fontSize)

/**
 * For very long lists: only what can be seen is on the page, and a bit more. Every row knows its place from its
 * height, so the list is as long as with all of them. Another `list` begins at its top.
 */
export function useSight<Row extends Tall>(list: string, rows: readonly Row[], always: readonly (string | null | undefined)[]) {
  const box = useRef<HTMLDivElement>(null)
  const [sight, setSight] = useState({ from: 0, to: FIRST })
  const shown = useRef(sight)

  const { tops, total } = useMemo(() => {
    let end = 0
    const tops = rows.map(({ height }) => (end += height) - height)
    return { tops, total: end }
  }, [rows])

  const look = useCallback((isNow = false) => {
    const element = box.current
    if (!element) return
    const rem = remNow()
    const [top, bottom] = [element.scrollTop / rem, (element.scrollTop + element.clientHeight) / rem]
    const next = { from: Math.floor(top / STEP) * STEP - EXTRA, to: Math.ceil(bottom / STEP) * STEP + EXTRA }
    const { from, to } = shown.current
    if (next.from === from && next.to === to) return
    // After a jump nothing of the new place is there yet. Then it can't wait for the next picture.
    const isFar = top < from || bottom > to
    shown.current = next
    if (isFar && isNow) flushSync(() => setSight(next))
    else setSight(next)
  }, [])

  useEffect(() => {
    const element = box.current
    if (!element) return
    const ears = new AbortController()
    element.addEventListener('scroll', () => look(true), { passive: true, signal: ears.signal })
    const watcher = new ResizeObserver(() => look())
    watcher.observe(element)
    return () => {
      ears.abort()
      watcher.disconnect()
    }
  }, [look])

  const inSight = rows.flatMap((row, i) => {
    const top = tops[i]!
    return (top + row.height > sight.from && top < sight.to) || always.includes(row.key) ? [{ row, top, place: i + 1 }] : []
  })

  /** Scrolls until this row can be seen. */
  const show = useCallback(
    (key: string) => {
      const at = rows.findIndex((row) => row.key === key)
      const element = box.current
      if (at < 0 || !element) return
      const rem = remNow()
      const [top, bottom] = [tops[at]! * rem, (tops[at]! + rows[at]!.height) * rem]
      if (top < element.scrollTop) element.scrollTop = top
      else if (bottom > element.scrollTop + element.clientHeight) element.scrollTop = bottom - element.clientHeight
    },
    [rows, tops],
  )
  const seen = useRef({ list, total })
  useLayoutEffect(() => {
    if (seen.current.list !== list && box.current) box.current.scrollTop = 0
    // The list can also get shorter while it is scrolled to its end.
    if (seen.current.list !== list || seen.current.total !== total) look()
    seen.current = { list, total }
  }, [look, list, total])

  return { box, total, inSight, show }
}
