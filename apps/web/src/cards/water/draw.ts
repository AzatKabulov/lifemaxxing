import { lessMotion, watchLook } from '../../look/look.ts'
import { makeBubbles, riseBubbles, swayOf, type Bubble } from './bubbles.ts'
import { BOTTOM, HEIGHT, heightOf, placeOf, SHAPE, wallsAt, WIDTH } from './glass.ts'
import { advance, heightAt, isStill, makeWater, POINTS, POUR, push, settle, stir } from './waves.ts'

/** The most bubbles at the same time, for a hand that clicks very fast. */
const MOST_BUBBLES = 60
/** Water that nobody poured here, like after Undo, makes waves too: so much for each step it goes up or down. */
const BY_ITSELF = 4
/** In shallow water there is no room for waves. */
const SHALLOW = 22
/** The light above the water, from its end down to the surface, in percent: like a soft shadow. It reaches this far. */
const GLOW = [0, 2, 7, 16, 31, 50]
const GLOW_HEIGHT = 30

export interface Basin {
  /** How much of the goal is in the glass. The water goes there by itself. */
  to: (part: number) => void
  /** A glass is poured in, at a place from 0 on the left to 1 on the right. */
  pour: (at?: number) => void
  /** The mouse moves over the glass, so far to the side. Both in the units of the drawing. */
  move: (x: number, by: number) => void
  /** Where on the surface a click was. */
  placeOf: (x: number) => number
  stop: () => void
}

/** The water in the glass on this canvas. It only works while something moves that can be seen. */
export function startWater(canvas: HTMLCanvasElement): Basin {
  const paper = canvas.getContext('2d')!
  const shape = new Path2D(SHAPE)
  const water = makeWater(0)
  let bubbles: Bubble[] = []
  let pours: number[] = []
  let isSeen = false
  let frame = 0
  let last = 0

  // A canvas doesn't know our color variables.
  const readColors = () => {
    const style = getComputedStyle(canvas)
    const glow = style.getPropertyValue('--a')
    return {
      deep: style.getPropertyValue('--wt').trim(),
      glow: GLOW.map((share) => `color-mix(in srgb, ${glow} ${share}%, transparent)`),
    }
  }
  let colors = readColors()

  const calm = () => Math.min(1, water.level / SHALLOW)
  const surfaceAt = (place: number) => water.level + heightAt(water, place) * calm()

  const drawWater = () => {
    const top = BOTTOM - water.level
    const [left, right] = wallsAt(water.level)

    const glow = paper.createLinearGradient(0, top - GLOW_HEIGHT, 0, top)
    for (const [i, color] of colors.glow.entries()) glow.addColorStop(i / (GLOW.length - 1), color)
    paper.globalAlpha = calm()
    paper.fillStyle = glow
    paper.fillRect(0, 0, WIDTH, HEIGHT)
    paper.globalAlpha = 1

    paper.beginPath()
    paper.moveTo(0, HEIGHT)
    paper.lineTo(0, top - water.heights[0]! * calm())
    for (let i = 0; i < POINTS; i++) paper.lineTo(left + ((right - left) * i) / (POINTS - 1), top - water.heights[i]! * calm())
    paper.lineTo(WIDTH, top - water.heights[POINTS - 1]! * calm())
    paper.lineTo(WIDTH, HEIGHT)
    // A small dent below the glass, where nobody sees it. Without it still water is a simple rectangle. The browser
    // draws that in another way, and learning it stops the page for 150 ms, just when the water comes to rest.
    paper.lineTo(WIDTH / 2, HEIGHT - 2)
    const fill = paper.createLinearGradient(0, top, 0, HEIGHT)
    fill.addColorStop(0, 'rgb(255 255 255 / 0.95)')
    fill.addColorStop(1, colors.deep)
    paper.fillStyle = fill
    paper.fill()
  }

  // Light inside and the color of the water around it, so they show in the white water above and in the dark below.
  const drawBubbles = () => {
    paper.lineWidth = 0.7
    paper.fillStyle = 'rgb(255 255 255 / 0.55)'
    paper.strokeStyle = colors.deep
    for (const bubble of bubbles) {
      if (bubble.wait > 0) continue
      const [left, right] = wallsAt(bubble.height)
      paper.globalAlpha = Math.min(1, -bubble.wait * 9)
      paper.beginPath()
      paper.arc(left + (right - left) * swayOf(bubble), BOTTOM - bubble.height, bubble.size, 0, 2 * Math.PI)
      paper.fill()
      paper.stroke()
    }
    paper.globalAlpha = 1
  }

  const draw = () => {
    paper.setTransform(canvas.width / WIDTH, 0, 0, canvas.height / HEIGHT, 0, 0)
    paper.clearRect(0, 0, WIDTH, HEIGHT)
    paper.save()
    paper.clip(shape)
    paper.fillStyle = 'rgb(255 255 255 / 0.1)'
    paper.fillRect(0, 0, WIDTH, HEIGHT)
    if (water.level > 0) drawWater()
    drawBubbles()
    paper.restore()
  }

  const onFrame = (now: number) => {
    const seconds = (now - last) / 1000
    last = now
    for (const at of pours) {
      push(water, at, -POUR)
      if (bubbles.length < MOST_BUBBLES) bubbles.push(...makeBubbles(at, Math.max(water.level, water.goal)))
    }
    pours = []
    advance(water, seconds)
    bubbles = riseBubbles(bubbles, Math.min(0.1, Math.max(0, seconds)), surfaceAt, ({ place, size }) => push(water, place, size * 9))
    draw()
    frame = isStill(water) && bubbles.length === 0 ? 0 : requestAnimationFrame(onFrame)
  }

  const sleep = () => {
    cancelAnimationFrame(frame)
    frame = 0
  }
  /** Starts the water, or shows at once how it is when nothing may move. */
  const wake = () => {
    if (lessMotion()) {
      sleep()
      pours = []
      bubbles = []
      settle(water)
      draw()
    } else if (!frame && isSeen && !document.hidden) {
      last = performance.now()
      frame = requestAnimationFrame(onFrame)
    }
  }
  const onHide = () => (document.hidden ? sleep() : wake())
  document.addEventListener('visibilitychange', onHide)
  // After the graphics card started again the canvas is empty, and water at rest would never be drawn.
  canvas.addEventListener('contextrestored', draw)

  const looks = watchLook(() => {
    colors = readColors()
    draw()
    wake()
  })

  const eye = new IntersectionObserver(([entry]) => {
    isSeen = entry!.isIntersecting
    if (isSeen) wake()
    else sleep()
  })
  eye.observe(canvas)

  // As many dots as the screen really has, so it is sharp on every one.
  const size = new ResizeObserver(([entry]) => {
    canvas.width = Math.round(entry!.contentRect.width * devicePixelRatio)
    canvas.height = Math.round(entry!.contentRect.height * devicePixelRatio)
    draw()
  })
  try {
    // This one also hears when the window goes to another screen, or when the page is zoomed.
    size.observe(canvas, { box: 'device-pixel-content-box' })
  } catch {
    size.observe(canvas)
  }

  return {
    to(part) {
      const goal = heightOf(part)
      if (goal === water.goal) return
      push(water, 0.7, Math.max(-POUR, Math.min(POUR, (water.goal - goal) * BY_ITSELF)))
      water.goal = goal
      wake()
    },
    pour(at = 0.4) {
      pours.push(at)
      wake()
    },
    move(x, by) {
      // The water piles up in front of the hand.
      stir(water, placeOf(x + Math.sign(by) * 5, water.level), Math.abs(by) * 14)
      wake()
    },
    placeOf: (x) => placeOf(x, water.level),
    stop() {
      sleep()
      looks()
      eye.disconnect()
      size.disconnect()
      document.removeEventListener('visibilitychange', onHide)
      canvas.removeEventListener('contextrestored', draw)
    },
  }
}
