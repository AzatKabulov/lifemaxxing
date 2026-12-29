import { dayStartOf, itemOf, lengthOf, lifeMinutes, stretchTo, type Item, type World } from '@lifemaxxxing/core'
import { useEffect, useRef, useState, type RefObject } from 'react'
import { hoursScroll, minuteAt } from './useWeekDrag.ts'
import { idOfKey } from './views.ts'

/** A press on the edge that goes this far pulls it. Less is a click, which opens the block. (px) */
const FAR = 3

export interface Pulled {
  key: string
  length_min: number
}

/** The lower edge of a block can be pulled down and up. It follows in steps, and Esc takes it back. */
export function useStretch({ rows }: World, board: RefObject<HTMLElement | null>, onDrop: (item: Item, length_min: number) => void) {
  const [pulled, setPulled] = useState<Pulled | null>(null)
  const end = useRef(() => {})
  useEffect(() => () => end.current(), [])

  const start = (press: PointerEvent, box: HTMLElement) => {
    const key = box.dataset.block!
    const item = itemOf(rows, idOfKey(key))
    if (press.button !== 0 || !press.isPrimary || item?.status !== 'open' || item.start_min === null) return
    end.current()
    const { pointerId, clientY } = press
    const dayStart = dayStartOf(rows)
    const old = lengthOf(item)
    /** The hand is a bit beside the edge. That much it stays beside it. (min) */
    const beside = lifeMinutes(rows, item.start_min) + old - minuteAt(board.current!, dayStart, clientY)
    const ears = new AbortController()
    let y = clientY
    let length = old
    let frame = 0
    const scroll = hoursScroll()

    const measure = () => {
      const next = stretchTo(rows, item, minuteAt(board.current!, dayStart, y) + beside)
      if (next === length) return
      length = next
      setPulled({ key, length_min: next })
    }
    const look = () => {
      scroll(board.current!.querySelector('.week-hours')!, y)
      measure()
      frame = requestAnimationFrame(look)
    }
    end.current = () => {
      ears.abort()
      cancelAnimationFrame(frame)
      setPulled(null)
    }

    const hear = <Type extends keyof WindowEventMap>(type: Type, then: (event: WindowEventMap[Type]) => void) =>
      window.addEventListener(type, then, { signal: ears.signal, capture: true })
    hear('pointermove', (event) => {
      if (event.pointerId !== pointerId) return
      y = event.clientY
      if (frame || Math.abs(y - clientY) < FAR) return
      // Letting go is no click on anything then.
      board.current!.setPointerCapture(pointerId)
      setPulled({ key, length_min: length })
      frame = requestAnimationFrame(look)
    })
    hear('pointerup', (event) => {
      if (event.pointerId !== pointerId) return
      y = event.clientY
      if (frame) measure()
      end.current()
      if (length !== old) onDrop(item, length)
    })
    hear('pointercancel', (event) => {
      if (event.pointerId === pointerId) end.current()
    })
    hear('blur', (event) => {
      if (event.target === window) end.current()
    })
    hear('keydown', (event) => {
      if (event.key !== 'Escape' || !frame) return
      event.preventDefault()
      end.current()
    })
  }

  return { pulled, start }
}
