import type { Server } from '@lifemaxxing/data'
import { makeTwin } from '@lifemaxxing/data/twin'

// The demo copy: no login, and a made-up server that keeps its rows in this browser. Not part of the real site.

export const DEMO_USER = '00000000-0000-4000-8000-000000000001'

/** A test can take the server away with this, also while the page is loaded again. */
const OFF = 'twin-off'

const isOnline = () => navigator.onLine && localStorage.getItem(OFF) === null

export function openDemo(): { userId: string; server: Server } {
  return { userId: DEMO_USER, server: makeTwin({ userId: DEMO_USER, keep: localStorage, isOnline }) }
}
