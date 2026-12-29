import type { CheckIn, Day, World } from '@lifemaxxxing/core'
import type { FC } from 'react'

export interface CheckInProps {
  world: World
  /** The day it was opened on. It stays the same when the clock goes past four. */
  day: Day
  /** Where to go on after a reload, else null. */
  step: string | null
  onStep: (key: string) => void
  onLeave: () => void
}

/** Both come as files of their own, so the first page stays small. They are fetched when the page has nothing to do. */
const FILES: Record<CheckIn, () => Promise<FC<CheckInProps>>> = {
  morning: async () => (await import('./MorningCheckIn.tsx')).MorningCheckIn,
  evening: async () => (await import('./EveningCheckIn.tsx')).EveningCheckIn,
}

const fetched: Partial<Record<CheckIn, Promise<FC<CheckInProps>>>> = {}

export function fetchView(which: CheckIn): Promise<FC<CheckInProps>> {
  const view = (fetched[which] ??= FILES[which]())
  // Without a connection it is tried again the next time.
  view.catch(() => delete fetched[which])
  return view
}
