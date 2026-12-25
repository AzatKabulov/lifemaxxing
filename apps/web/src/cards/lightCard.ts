import type { CardKey } from '@lifemaxxing/core'
import { lessMotion } from '../look/look.ts'

/** Goes to another card and lets it light up, with the keys on the first thing in it. False when it isn't on the page. */
export function lightCard(key: CardKey): boolean {
  const place = document.querySelector<HTMLElement>(`[data-card="${key}"]`)
  if (!place) return false
  place.scrollIntoView({ block: 'center', behavior: lessMotion() ? 'instant' : 'smooth' })
  place.querySelector<HTMLElement>('[role="slider"], input, button')?.focus({ preventScroll: true })
  // The second time it has to begin again.
  delete place.dataset.lit
  place.getBoundingClientRect()
  place.dataset.lit = ''
  return true
}
