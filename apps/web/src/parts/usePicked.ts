import { useLayoutEffect, useRef } from 'react'
import { lessMotion } from '../look/look.ts'

const FRONT = 210
const BACK = 360
const PICTURES = 18

type Edges = readonly [top: number, right: number, bottom: number, left: number]

const cut = (edges: Edges) => `inset(${edges.map((edge) => `${edge.toFixed(1)}px`).join(' ')} round var(--pick-round))`

/** What is cut out right now, also in the middle of a move. */
function readCut(element: Element): Edges | null {
  const numbers = /^inset\(([^)]*?)(?: round|\))/.exec(getComputedStyle(element).clipPath)?.[1]?.split(/\s+/).map(Number.parseFloat)
  if (!numbers || numbers.length === 0 || numbers.some(Number.isNaN)) return null
  const [top = 0, right = top, bottom = top, left = right] = numbers
  return [top, right, bottom, left]
}

/** Slows down towards the end. */
const settle = (share: number) => 1 - (1 - Math.min(1, share)) ** 3.4

/** The pictures of a move: the edge in front is quicker than the one behind, so the shape stretches on its way. */
function stretch(from: Edges, to: Edges): Keyframe[] {
  const times = to.map((edge, i) => (edge < from[i]! ? FRONT : BACK))
  return Array.from({ length: PICTURES + 1 }, (_, picture) => {
    const now = (picture / PICTURES) * BACK
    const edges = to.map((edge, i) => from[i]! + (edge - from[i]!) * settle(now / times[i]!)) as unknown as Edges
    return { clipPath: cut(edges) }
  })
}

/**
 * Moves a shape over the picked child of a list. The list holds the normal look, `shape` is a copy on top in the
 * picked look, and only the part inside the shape shows. So words change color exactly where the shape is.
 * Children are found by `data-key`.
 */
export function usePicked<List extends HTMLElement>(picked: string) {
  const list = useRef<List>(null)
  const shape = useRef<HTMLDivElement>(null)
  const move = useRef<Animation | null>(null)
  const shown = useRef(false)

  useLayoutEffect(() => {
    const box = list.current
    const copy = shape.current
    if (!box || !copy) return

    const place = (moving: boolean) => {
      const child = box.querySelector<HTMLElement>(`:scope > [data-key="${CSS.escape(picked)}"]`)
      const from = moving && shown.current && !lessMotion() ? readCut(copy) : null
      move.current?.cancel()
      copy.hidden = !child
      shown.current = Boolean(child)
      if (!child) return
      const { offsetTop: top, offsetLeft: left, offsetWidth: width, offsetHeight: height } = child
      // Half a pixel more on the right, because these numbers are rounded.
      const to: Edges = [top, box.clientWidth - left - width - 0.5, box.clientHeight - top - height, left]
      copy.style.clipPath = cut(to)
      if (from) move.current = copy.animate(stretch(from, to), { duration: BACK })
    }

    place(true)
    let first = true
    const watcher = new ResizeObserver(() => {
      if (!first) place(false)
      first = false
    })
    watcher.observe(box)
    return () => watcher.disconnect()
  }, [picked])

  return { list, shape }
}
