import { useLayoutEffect, useRef, useState, type FocusEvent, type RefObject } from 'react'
import { flushSync } from 'react-dom'
import { hasLostFocus, lineOf } from '../day/useWalk.ts'
import { isCovered } from '../parts/Layer.tsx'

const PAGE = 8

/**
 * Like `useWalk`, for a list of which only a part is on the page: one stop for the Tab key, and the arrow keys go from
 * line to line. `stop` always has to be drawn, wherever the list is scrolled to.
 */
export function useTaskWalk(box: RefObject<HTMLElement | null>, all: readonly string[]) {
  const here = useRef<{ id: string; at: number } | null>(null)
  const [last, setLast] = useState<string | null>(null)
  const stop = last !== null && all.includes(last) ? last : all[0]

  const focus = (id: string) => {
    // The line it comes from can leave the page right now. It must not take the focus back.
    here.current = null
    flushSync(() => setLast(id))
    box.current?.querySelector<HTMLElement>(`[data-line="${CSS.escape(id)}"] [role="checkbox"]`)?.focus()
  }

  // After every change: is the line with the focus gone? Then the one that takes its place gets it.
  useLayoutEffect(() => {
    if (!here.current) return
    const { id, at } = here.current
    if (!hasLostFocus()) {
      here.current = { id, at: Math.max(0, all.indexOf(id)) }
      return
    }
    here.current = null
    const next = all.includes(id) ? id : all[Math.min(at, all.length - 1)]
    if (next) queueMicrotask(() => focus(next))
    else box.current?.focus({ preventScroll: true })
  })

  return {
    stop,
    /** Goes on from a line. Tells whether the key means anything here. */
    go: (key: string, id: string): boolean => {
      const at = all.indexOf(id)
      const end = all.length - 1
      const places: Record<string, number> = {
        ArrowUp: at - 1,
        ArrowDown: at + 1,
        PageUp: Math.max(0, at - PAGE),
        PageDown: Math.min(end, at + PAGE),
        Home: 0,
        End: end,
      }
      const place = places[key]
      if (place === undefined) return false
      if (all[place]) focus(all[place])
      return true
    },
    onFocus: ({ target }: FocusEvent) => {
      const id = lineOf(target)
      if (!id) return
      here.current = { id, at: all.indexOf(id) }
      setLast(id)
    },
    onBlur: () => {
      // An open sheet gives the focus back when it closes.
      if (!isCovered()) here.current = null
    },
  }
}
