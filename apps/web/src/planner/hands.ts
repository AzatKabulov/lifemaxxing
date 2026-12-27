// What the hands of the owner do, for things that come by themselves and have to wait for a quiet moment.

let touchedAt = -Infinity
let isHolding = false

const touch = () => (touchedAt = performance.now())
const listen = (type: 'pointermove' | 'pointerdown' | 'pointerup' | 'pointercancel' | 'keydown', hear: (event: Event) => void) =>
  window.addEventListener(type, hear, { passive: true, capture: true })

listen('keydown', touch)
for (const type of ['pointermove', 'pointerdown', 'pointerup', 'pointercancel'] as const) {
  listen(type, (event) => {
    // A thing can also be held without moving it. `buttons` is right again after a hand let go outside of the window.
    isHolding = type !== 'pointercancel' && (event as PointerEvent).buttons > 0
    touch()
  })
}

/** How long nobody has touched mouse, screen or keys, in milliseconds. 0 as long as something is held. */
export const restsFor = (): number => (isHolding ? 0 : performance.now() - touchedAt)
