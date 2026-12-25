import { useLayoutEffect, useRef, useState, type FocusEvent, type RefObject } from 'react'
import { isCovered } from '../parts/Layer.tsx'

/** The line that something belongs to. */
export const lineOf = (target: EventTarget): string | undefined => (target as Element).closest<HTMLElement>('[data-line]')?.dataset.line

/** What had the keys has gone, and nothing else has taken them. */
export function hasLostFocus(): boolean {
  const active = document.activeElement
  return !active || active === document.body || active.closest('[inert]') !== null
}

/**
 * The whole list is one stop for the Tab key, and the arrow keys go from line to line. When the line with the focus
 * goes away, the focus goes to the one that takes its place. A line that only moved keeps it.
 */
export function useWalk(box: RefObject<HTMLElement | null>, open: readonly string[], done: readonly string[]) {
  const all = [...open, ...done]
  const here = useRef<{ id: string; at: number; wasDone: boolean } | null>(null)
  const [last, setLast] = useState<string | null>(null)

  const focus = (id: string, options?: FocusOptions) =>
    box.current?.querySelector<HTMLElement>(`[data-line="${CSS.escape(id)}"]:not([inert]) :is([role="checkbox"], [role="switch"])`)?.focus(options)

  // After every change: is the line with the focus still there?
  useLayoutEffect(() => {
    if (!here.current) return
    const { id, at, wasDone } = here.current
    if (!hasLostFocus()) {
      if (lineOf(document.activeElement!) === id) here.current = { id, at: all.indexOf(id), wasDone: done.includes(id) }
      return
    }
    const others = wasDone ? all : open
    const next = open.includes(id) || (wasDone && done.includes(id)) ? id : others[Math.min(at, others.length - 1)]
    here.current = null
    if (next) focus(next, { preventScroll: true })
    else box.current?.querySelector<HTMLElement>('button:not([inert] *)')?.focus({ preventScroll: true })
  })

  return {
    /** The one line that can be reached with Tab. */
    stop: last !== null && all.includes(last) ? last : all[0],
    /** Goes on from a line. Tells whether the key means anything here. */
    go: (key: string, id: string): boolean => {
      const at = all.indexOf(id)
      const places: Record<string, number> = { ArrowUp: at - 1, ArrowDown: at + 1, Home: 0, End: all.length - 1 }
      const place = places[key]
      if (place === undefined) return false
      if (all[place]) focus(all[place])
      return true
    },
    onFocus: ({ target }: FocusEvent) => {
      const id = lineOf(target)
      if (!id) return
      here.current = { id, at: all.indexOf(id), wasDone: done.includes(id) }
      setLast(id)
    },
    onBlur: () => {
      // An open sheet gives the focus back when it closes.
      if (!isCovered()) here.current = null
    },
  }
}
