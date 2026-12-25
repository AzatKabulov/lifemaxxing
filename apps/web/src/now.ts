import { useSyncExternalStore } from 'react'

export const timezone = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone

const MINUTE = 60_000
const minuteOf = (at: Date) => Math.floor(at.getTime() / MINUTE)

let now = new Date()
const listeners = new Set<() => void>()
let timer = 0

function update() {
  const next = new Date()
  if (minuteOf(next) !== minuteOf(now)) {
    now = next
    for (const tell of listeners) tell()
  }
  clearTimeout(timer)
  // Again at the start of the next minute.
  if (listeners.size > 0) timer = window.setTimeout(update, MINUTE - (Date.now() % MINUTE) + 20)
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

/** The time. It is a new one every minute. */
export const useNow = (): Date => useSyncExternalStore(subscribe, () => now)
