import { lessMotion } from './look.ts'

/** Small celebrations on their own layer above everything. The layer ignores the mouse. */
let layer: HTMLElement | null = null

function add(className: string, x: number, y: number): HTMLElement {
  if (!layer?.isConnected) {
    layer = document.createElement('div')
    layer.className = 'effects'
    layer.setAttribute('aria-hidden', 'true')
    document.body.append(layer)
  }
  const thing = document.createElement('i')
  thing.className = className
  thing.style.left = `${x}px`
  thing.style.top = `${y}px`
  layer.append(thing)
  return thing
}

function run(thing: HTMLElement, frames: Keyframe[], duration: number, delay = 0) {
  const animation = thing.animate(frames, { duration, delay, easing: 'cubic-bezier(0.23, 1, 0.32, 1)', fill: 'both' })
  const clear = () => thing.remove()
  animation.finished.then(clear, clear)
}

const middleOf = (element: Element) => {
  const { left, top, width, height } = element.getBoundingClientRect()
  return { x: left + width / 2, y: top + height / 2, size: Math.max(width, height) }
}

/** A soft ring that spreads out, for a new color. */
export function spreadRing(from: Element): void {
  if (lessMotion()) return
  const { x, y } = middleOf(from)
  const ring = add('effect-ring', x, y)
  run(ring, [{ transform: 'scale(0.2)', opacity: 0.7 }, { transform: 'scale(5)', opacity: 0 }], 850)
}

/** Short rays around something that was just done. */
export function burst(around: Element, rays = 10): void {
  if (lessMotion()) return
  const { x, y, size } = middleOf(around)
  const from = size * 0.62
  for (let i = 0; i < rays; i++) {
    const turn = `rotate(${(360 / rays) * i}deg)`
    run(
      add('effect-ray', x, y),
      [
        { transform: `${turn} translateY(${-from}px) scaleY(0.2)`, opacity: 1 },
        { transform: `${turn} translateY(${-from * 1.55}px) scaleY(1)`, opacity: 1, offset: 0.45 },
        { transform: `${turn} translateY(${-from * 1.9}px) scaleY(0.1)`, opacity: 0 },
      ],
      520,
    )
  }
}

/** A few words that float up and fade, like "+1". */
export function pop(from: Element, words: string): void {
  const { x, y } = middleOf(from)
  const text = add('effect-pop', x, y)
  text.textContent = words
  const rise = lessMotion() ? 0 : 34
  run(
    text,
    [
      { transform: 'translate(-50%, -50%) scale(0.8)', opacity: 0 },
      { transform: `translate(-50%, calc(-50% - ${rise * 0.7}px)) scale(1)`, opacity: 1, offset: 0.3 },
      { transform: `translate(-50%, calc(-50% - ${rise}px)) scale(1)`, opacity: 0 },
    ],
    750,
  )
}
