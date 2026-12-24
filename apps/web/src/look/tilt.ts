import { lessMotion } from './look.ts'

const MOST_DEGREES = 2.5
/** Wider cards tilt less, so their edges never swing further than those of a small one. */
const FULL_TILT_WIDTH = 520
const FOLLOW_MS = 70

interface Tilting {
  card: HTMLElement
  light: HTMLElement | null
  box: DOMRect
  most: number
  x: number
  y: number
  goalX: number
  goalY: number
}

/**
 * Cards lean a little towards the mouse, and a soft light follows it. One listener for the whole page,
 * one card at a time, only with a real mouse, and never while a button is held down.
 */
export function startTilt(): () => void {
  const moving = new Map<HTMLElement, Tilting>()
  let current: Tilting | null = null
  let held = false
  let frame = 0
  let last = 0

  const measure = (card: HTMLElement): Tilting => {
    const known = moving.get(card)
    if (known) return known
    const box = card.getBoundingClientRect()
    const light = card.querySelector<HTMLElement>(':scope > .card-light > i')
    const most = MOST_DEGREES * Math.min(1, FULL_TILT_WIDTH / box.width)
    const tilting = { card, light, box, most, x: 0, y: 0, goalX: 0, goalY: 0 }
    moving.set(card, tilting)
    return tilting
  }

  const draw = (now: number) => {
    const share = 1 - Math.exp(-Math.min(50, now - last) / FOLLOW_MS)
    last = now
    for (const tilting of moving.values()) {
      tilting.x += (tilting.goalX - tilting.x) * share
      tilting.y += (tilting.goalY - tilting.y) * share
      const rests = tilting !== current && Math.abs(tilting.x) + Math.abs(tilting.y) < 0.01
      if (rests) {
        tilting.card.style.transform = ''
        moving.delete(tilting.card)
      } else {
        tilting.card.style.transform = `perspective(1200px) rotateX(${tilting.x.toFixed(3)}deg) rotateY(${tilting.y.toFixed(3)}deg)`
      }
    }
    frame = moving.size > 0 ? requestAnimationFrame(draw) : 0
  }

  const wake = () => {
    if (frame) return
    last = performance.now()
    frame = requestAnimationFrame(draw)
  }

  const letGo = () => {
    if (!current) return
    current.goalX = 0
    current.goalY = 0
    current.light?.removeAttribute('data-on')
    current = null
    wake()
  }

  const onMove = (event: PointerEvent) => {
    if (event.pointerType !== 'mouse' || held || lessMotion()) return letGo()
    const card = (event.target as Element).closest<HTMLElement>('[data-tilt]')
    if (card !== current?.card) {
      letGo()
      if (!card) return
      current = measure(card)
      current.light?.setAttribute('data-on', '')
    }
    if (!current) return
    const { box, most, light } = current
    const across = (event.clientX - box.left) / box.width
    const down = (event.clientY - box.top) / box.height
    current.goalX = (0.5 - down) * 2 * most
    current.goalY = (across - 0.5) * 2 * most
    if (light) light.style.setProperty('translate', `${event.clientX - box.left}px ${event.clientY - box.top}px`)
    wake()
  }

  const onDown = () => {
    held = true
    letGo()
  }
  const onUp = () => {
    held = false
  }
  // The card moved away under the mouse, so it is measured again.
  const onScroll = () => {
    letGo()
    for (const tilting of moving.values()) tilting.card.style.transform = ''
    moving.clear()
  }

  const passive = { passive: true, capture: true }
  document.addEventListener('pointermove', onMove, passive)
  document.addEventListener('pointerdown', onDown, passive)
  document.addEventListener('pointerup', onUp, passive)
  document.addEventListener('pointercancel', onUp, passive)
  document.addEventListener('pointerleave', letGo, passive)
  document.addEventListener('scroll', onScroll, passive)
  return () => {
    cancelAnimationFrame(frame)
    onScroll()
    document.removeEventListener('pointermove', onMove, passive)
    document.removeEventListener('pointerdown', onDown, passive)
    document.removeEventListener('pointerup', onUp, passive)
    document.removeEventListener('pointercancel', onUp, passive)
    document.removeEventListener('pointerleave', letGo, passive)
    document.removeEventListener('scroll', onScroll, passive)
  }
}
