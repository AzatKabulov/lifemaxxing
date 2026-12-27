import { animate, useMotionValue } from 'motion/react'
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { flushSync } from 'react-dom'
import { lessMotion } from '../look/look.ts'
import { SPRING } from '../look/timing.ts'

/** A press that goes this far is a drag. A quick click slips a little, so a short press may go further. (px, ms) */
const FAR = 6
const SLIP = 24
const QUICK = 150
export const isDrag = (way: number, time: number) => way > SLIP || (way > FAR && time > QUICK)
/** A finger usually wants to scroll. Only after resting this long it picks something up. (ms) */
const REST = 350
/** This close to the upper or lower edge the page scrolls along, the closer the faster. (px, px per ms) */
const EDGE = 72
export const FASTEST = 1.2
/** It stops when so much can be seen behind the end of the card. (px) */
const BEHIND = 16

export interface Spot {
  /** Where the pointer is. */
  x: number
  y: number
  /** How high the middle of the copy is, because the hand can have it at its edge. */
  middle: number
}

/** What is in the hand. */
export interface Held {
  id: string
  /** Where on the screen its copy started from. */
  left: number
  top: number
  width: number
  height: number
  /** Where in it the hand is, as a `transform-origin`. */
  grip: string
  /** It was let go: the copy flies to its place, or it gets small and goes into something. */
  leaves: 'no' | 'to its place' | 'into something'
}

interface DragActs {
  /** In every frame, also while the hand rests: the page can scroll below it. */
  over: (id: string, spot: Spot) => void
  /** It is let go here, or taken back (null). Gives what it goes into, if it doesn't have a place of its own there. */
  drop: (id: string, spot: Spot | null) => Element | null
  /** The thing itself, where it is now. */
  find: (id: string) => Element | null
}

/** Where something will be when it has come to rest. A slide that still runs changes only how it looks. */
export function restOf(element: Element) {
  let { left, top } = element.getBoundingClientRect()
  for (let one: Element | null = element; one; one = one.parentElement) {
    const { e, f } = new DOMMatrix(getComputedStyle(one).transform)
    left -= e
    top -= f
  }
  return { left, top }
}

/** From 0, far from the edge, to 1. */
export const near = (away: number) => Math.min(1, Math.max(0, 1 - away / EDGE))

/** Scrolls the page when the pointer is near its edge, but only until the end of the card can be seen. */
function scrollNear(thing: Element, y: number, passed: number) {
  const page = thing.closest('.page')
  const card = thing.closest('.card')?.getBoundingClientRect()
  if (!page || !card) return
  const { top, bottom } = page.getBoundingClientRect()
  const down = Math.min(near(bottom - y) * FASTEST * passed, Math.max(0, card.bottom + BEHIND - bottom))
  const up = Math.min(near(y - top) * FASTEST * passed, Math.max(0, top + BEHIND - card.top))
  if (down !== up) page.scrollTop += down - up
}

/**
 * Picks something up: with the mouse, a pen, or a finger that rests first. A copy follows the pointer exactly.
 * Let go, it flies to its place with the speed of the hand. Esc takes it back.
 */
export function useDrag(holder: RefObject<HTMLElement | null>, acts: DragActs) {
  const x = useMotionValue(0)
  const y = useMotionValue(0)
  const [held, setHeld] = useState<Held | null>(null)
  const isHolding = useRef(false)
  /** Ends everything at once, also in the middle of a flight. */
  const end = useRef(() => {})
  const latest = useRef(acts)
  useLayoutEffect(() => {
    latest.current = acts
  })
  useEffect(() => () => end.current(), [])

  // As long as a finger holds something, the page must not scroll away below it. Safari only asks what was listening
  // before the finger came.
  const stay = useRef((event: Event) => {
    if (isHolding.current) event.preventDefault()
  })
  useEffect(() => {
    const ears = new AbortController()
    holder.current?.addEventListener('touchmove', stay.current, { passive: false, signal: ears.signal })
    holder.current?.addEventListener('contextmenu', stay.current, { signal: ears.signal })
    return () => ears.abort()
  }, [holder])

  const start = (press: PointerEvent, id: string, thing: HTMLElement) => {
    if (press.button !== 0 || !press.isPrimary) return
    end.current()
    const { pointerId, pointerType, timeStamp } = press
    const pressed = press.target as Element
    const isKnob = pressed.closest('[role="checkbox"], [role="switch"], [role="radio"]') !== null
    const from = { x: press.clientX, y: press.clientY }
    const ears = new AbortController()
    let at = from
    let home = new DOMRect()
    let frame = 0
    let wait = 0
    let last = 0
    let isOver = false

    const spot = (): Spot => ({ ...at, middle: home.top + home.height / 2 + at.y - from.y })
    const follow = () => [x.set(at.x - from.x), y.set(at.y - from.y)]

    /** Nothing is held any more. */
    const letLoose = () => {
      ears.abort()
      clearTimeout(wait)
      cancelAnimationFrame(frame)
      isHolding.current = false
    }
    end.current = () => {
      if (isOver) return
      isOver = true
      if (isHolding.current) latest.current.drop(id, null)
      letLoose()
      setHeld(null)
    }

    const look = (now: number) => {
      if (holder.current) scrollNear(holder.current, at.y, Math.min(50, now - last))
      last = now
      latest.current.over(id, spot())
      frame = requestAnimationFrame(look)
    }

    const lift = () => {
      // From now on all of this pointer belongs to the box, so letting go is no click on anything.
      holder.current?.setPointerCapture(pointerId)
      // What the finger touched can leave the page, and then the box doesn't hear it any more.
      pressed.addEventListener('touchmove', stay.current, { passive: false, signal: ears.signal })
      isHolding.current = true
      home = thing.getBoundingClientRect()
      const { left, top, width, height } = home
      x.jump(at.x - from.x)
      y.jump(at.y - from.y)
      setHeld({ id, left, top, width, height, grip: `${from.x - left}px ${from.y - top}px`, leaves: 'no' })
      last = performance.now()
      frame = requestAnimationFrame(look)
    }

    const letGo = (isMeant: boolean) => {
      const speed = [x.getVelocity(), y.getVelocity()] as const
      letLoose()
      const into = flushSync(() => {
        const goesInto = latest.current.drop(id, isMeant ? spot() : null)
        setHeld((now) => now && { ...now, leaves: goesInto ? 'into something' : 'to its place' })
        return goesInto
      })
      const place = into ?? latest.current.find(id)
      if (!place || lessMotion()) return end.current()
      const { left, top } = restOf(place)
      // What goes into something goes there with the point where the hand has it.
      const to = into ? [left + into.clientWidth / 2 - from.x, top + into.clientHeight / 2 - from.y] : [left - home.left, top - home.top]
      const finish = end.current
      void Promise.all([
        animate(x, to[0]!, { ...SPRING.snap, velocity: speed[0], restDelta: 0.5, restSpeed: 20 }),
        animate(y, to[1]!, { ...SPRING.snap, velocity: speed[1], restDelta: 0.5, restSpeed: 20 }),
      ]).then(finish)
    }
    const takeBack = () => (isHolding.current ? letGo(false) : end.current())

    const hear = <Type extends keyof WindowEventMap>(type: Type, then: (event: WindowEventMap[Type]) => void) =>
      window.addEventListener(type, then, { signal: ears.signal, capture: true })

    hear('pointermove', (event) => {
      if (event.pointerId !== pointerId) return
      at = { x: event.clientX, y: event.clientY }
      if (isHolding.current) return follow()
      // When a finger moves, the browser scrolls the page and cancels the pointer.
      if (pointerType === 'touch') return
      // A check or a switch never counts as pressed for long: holding it a little is still a click.
      if (isDrag(Math.hypot(at.x - from.x, at.y - from.y), isKnob ? 0 : event.timeStamp - timeStamp)) lift()
    })
    hear('pointerup', (event) => {
      if (event.pointerId !== pointerId) return
      if (!isHolding.current) return end.current()
      // A quick hand can let go further on than it was last seen.
      if (event.clientX !== at.x || event.clientY !== at.y) {
        at = { x: event.clientX, y: event.clientY }
        follow()
      }
      letGo(true)
    })
    hear('pointercancel', (event) => {
      if (event.pointerId === pointerId) takeBack()
    })
    hear('blur', (event) => {
      if (event.target === window) takeBack()
    })
    hear('keydown', (event) => {
      if (event.key !== 'Escape' || !isHolding.current) return
      event.preventDefault()
      takeBack()
    })
    if (pointerType === 'touch') wait = window.setTimeout(lift, REST)
  }

  return { held, x, y, start }
}
