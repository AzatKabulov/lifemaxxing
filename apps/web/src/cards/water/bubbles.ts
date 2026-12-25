// The bubbles of a poured glass, as numbers only. Heights and places are the ones of waves.ts.

export interface Bubble {
  /** Where it goes up, and how far it swings around that. */
  readonly place: number
  readonly swing: number
  readonly size: number
  readonly speed: number
  /** Above the bottom of the glass. */
  height: number
  /** It starts after this time. Below 0 it says how long it is on its way. */
  wait: number
  age: number
}

/** So many with each pour. */
export const BUBBLES = 12
/** They come while the glass is heard. */
const SPREAD = 0.45
/** With less water than this there is no room for them. */
const DEPTH = 10

/** Water that falls in takes air down with it. Small bubbles go up slower. */
export function makeBubbles(at: number, level: number, chance: () => number = Math.random): Bubble[] {
  if (level < DEPTH) return []
  return Array.from({ length: BUBBLES }, (_, i) => {
    const size = 0.9 + 2.1 * chance() ** 2
    return {
      place: Math.min(0.94, Math.max(0.06, at + (chance() + chance() - 1) * 0.3)),
      swing: 0.006 + 0.012 * chance(),
      size,
      speed: 62 + 18 * size + 14 * chance(),
      height: size + (level - 3 * size) * (0.1 + 0.55 * chance()),
      wait: (i / BUBBLES) * SPREAD,
      age: chance() * 6,
    }
  })
}

/** Where it is right now, 0 to 1 across the surface. */
export const swayOf = ({ place, swing, age }: Bubble): number => place + swing * Math.sin(age * 9)

/** Lets them go up. One that reaches the surface is gone, and `onTop` hears of it. */
export function riseBubbles(bubbles: Bubble[], seconds: number, surfaceAt: (place: number) => number, onTop: (bubble: Bubble) => void): Bubble[] {
  return bubbles.filter((bubble) => {
    bubble.age += seconds
    bubble.wait -= seconds
    if (bubble.wait > 0) return true
    bubble.height += bubble.speed * seconds
    if (bubble.height + bubble.size < surfaceAt(bubble.place)) return true
    onTop(bubble)
    return false
  })
}
