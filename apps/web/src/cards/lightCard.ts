import type { CardKey } from '@lifemaxxxing/core'
import { lessMotion } from '../look/look.ts'

/** Where the keys go: to what logs something. The button in the head of a card only opens its settings. */
const PLACES = ['[role="slider"]', 'input', '.card-head ~ * button:not([tabindex="-1"])', 'button']

/** Goes to another card and lets it light up, with the keys on what logs something there. False when it isn't on the page. */
export function lightCard(key: CardKey): boolean {
  const place = document.querySelector<HTMLElement>(`[data-card="${key}"]`)
  if (!place) return false
  place.scrollIntoView({ block: 'center', behavior: lessMotion() ? 'instant' : 'smooth' })
  const first = PLACES.map((one) => place.querySelector<HTMLElement>(one)).find((one) => one !== null)
  first?.focus({ preventScroll: true })
  // The second time it has to begin again.
  delete place.dataset.lit
  place.getBoundingClientRect()
  place.dataset.lit = ''
  return true
}
