import { DAY_START, lifeDay, minutesOfDay, type Day } from '@lifemaxxing/core'
import { useSyncExternalStore } from 'react'

export const timezone = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone

interface Now {
  /** The life day. It changes at 04:00, not at midnight. */
  day: Day
  /** Minutes since midnight on the clock of this laptop. */
  minutes: number
}

const read = (): Now => {
  const at = new Date()
  const zone = timezone()
  return { day: lifeDay(at, zone, DAY_START), minutes: minutesOfDay(at, zone) }
}

let now = read()
const listeners = new Set<() => void>()
let timer = 0

function update() {
  const next = read()
  if (next.day !== now.day || next.minutes !== now.minutes) {
    now = next
    for (const tell of listeners) tell()
  }
  clearTimeout(timer)
  // Again at the start of the next minute.
  if (listeners.size > 0) timer = window.setTimeout(update, 60_000 - (Date.now() % 60_000) + 20)
}

function subscribe(tell: () => void) {
  listeners.add(tell)
  if (listeners.size === 1) update()
  return () => {
    listeners.delete(tell)
    if (listeners.size === 0) clearTimeout(timer)
  }
}

// A laptop that slept shows the right time at once.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && listeners.size > 0) update()
})

export const useNow = (): Now => useSyncExternalStore(subscribe, () => now)
