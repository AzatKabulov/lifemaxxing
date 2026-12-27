import { changeProfile, firstStart } from '@lifemaxxing/core'
import { isInPocket, NoAnswer, openStore, type Server, type Store } from '@lifemaxxing/data'
import { focusKeeper } from '../focus/keeper.ts'
import { getLook } from '../look/look.ts'
import { play } from '../look/sounds.ts'
import { timezone } from '../now.ts'
import { isCovered } from '../parts/Layer.tsx'
import { say } from '../parts/messages.ts'
import { errorNotes } from './errors.ts'
import { restsFor } from './hands.ts'
import { lookKeeper } from './look.ts'
import { sealKeeper } from './seal.ts'
import { undoWithKeys } from './undo.ts'

// From the first moment on, also before anybody is signed in. The notes wait until a planner is open.
const { note, writeTo } = errorNotes(import.meta.env.VITE_VERSION, () => window.location.pathname)
window.addEventListener('error', ({ error, message }) => {
  // This one is harmless: something changed its size twice within one frame.
  if (!message.startsWith('ResizeObserver loop')) note(error ?? message)
})
window.addEventListener('unhandledrejection', ({ reason }) => note(reason))

/** After so long without mouse and keys nobody is in the middle of something. */
const QUIET = 1000

/** By then the browser's database of another tab has a step for sure. When it still lies in the pocket, that tab was closed. (ms) */
const SURELY_WRITTEN = 1000

/** Opens the planner of one person and ties it to this browser: its connection, its keys, its look and its mistakes. */
export function openPlanner(userId: string, server: Server): Store {
  const look = lookKeeper(userId)
  const seals = sealKeeper({ isHidden: () => document.hidden, isBusy: () => restsFor() < QUIET })
  const focus = focusKeeper({
    isHidden: () => document.hidden,
    ring: () => play('done'),
    say,
    name: (words) => {
      document.title = words ?? 'Lifemaxxing'
    },
  })

  const store = openStore({
    userId,
    server,
    timezone,
    isHidden: () => document.hidden && !focus.isRunning(),
    storage: localStorage,
    begin: (world) => {
      const { color, sound, lessMotion } = getLook()
      const laptop = { timezone: timezone(), color, sound, less_motion: lessMotion }
      return [...firstStart(world, laptop), ...changeProfile(world, { timezone: laptop.timezone }), ...look.begin(world)]
    },
    onTrouble: (error) => {
      if (!(error instanceof NoAnswer)) note(error)
    },
    onRefused: ({ changes }, error) => {
      // A note that is refused is not worth another note.
      if (changes.every(({ table }) => table === 'client_errors')) return
      note(error, JSON.stringify(changes))
      // The owner didn't do that one, so there is nothing to say.
      if (seals.refused(changes)) return
      say("Your last change couldn't be saved, so it was taken back.")
    },
  })

  const page = new AbortController()
  const { signal } = page
  const wake = () => {
    if (document.hidden) return
    store.wake()
    focus.wake()
  }
  window.addEventListener('online', wake, { signal })
  window.addEventListener('focus', wake, { signal })
  document.addEventListener('visibilitychange', wake, { signal })
  let looking = 0
  window.addEventListener(
    'storage',
    ({ key, newValue }) => {
      if (!isInPocket(key) || newValue === null) return
      clearTimeout(looking)
      looking = window.setTimeout(store.takeOver, SURELY_WRITTEN)
    },
    { signal },
  )
  document.addEventListener(
    'keydown',
    (event) => {
      if (!isCovered()) undoWithKeys(store, event)
    },
    { signal },
  )
  window.addEventListener(
    'beforeunload',
    (event) => {
      // Only when the browser can't keep it: closing the page would lose it.
      const { kept, waiting } = store.read()
      if (!kept && waiting > 0) event.preventDefault()
    },
    { signal },
  )
  const stops = [writeTo(store), look.tieTo(store), seals.tieTo(store), focus.tieTo(store)]

  return {
    ...store,
    forget() {
      look.forget()
      return store.forget()
    },
    close() {
      page.abort()
      clearTimeout(looking)
      for (const stop of stops) stop()
      store.close()
    },
  }
}
