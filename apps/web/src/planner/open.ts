import { changeProfile, firstStart } from '@lifemaxxing/core'
import { NoAnswer, openStore, type Server, type Store } from '@lifemaxxing/data'
import { getLook } from '../look/look.ts'
import { timezone } from '../now.ts'
import { isCovered } from '../parts/Layer.tsx'
import { say } from '../parts/messages.ts'
import { errorNotes } from './errors.ts'
import { lookKeeper } from './look.ts'
import { sealKeeper } from './seal.ts'

// From the first moment on, also before anybody is signed in. The notes wait until a planner is open.
const { note, writeTo } = errorNotes(import.meta.env.VITE_VERSION, () => window.location.pathname)
window.addEventListener('error', ({ error, message }) => {
  // This one is harmless: something changed its size twice within one frame.
  if (!message.startsWith('ResizeObserver loop')) note(error ?? message)
})
window.addEventListener('unhandledrejection', ({ reason }) => note(reason))

/** In a text field, Ctrl+Z belongs to the text. */
const isTyping = (target: EventTarget | null) => target instanceof HTMLElement && target.matches('input, textarea, select, [contenteditable]')

const isUndo = ({ key, ctrlKey, metaKey, shiftKey, altKey }: KeyboardEvent) =>
  key.toLowerCase() === 'z' && (ctrlKey || metaKey) && !shiftKey && !altKey

/** Opens the planner of one person and ties it to this browser: its connection, its keys, its look and its mistakes. */
export function openPlanner(userId: string, server: Server): Store {
  const look = lookKeeper()
  const seals = sealKeeper({ isHidden: () => document.hidden })

  const store = openStore({
    userId,
    server,
    timezone,
    isHidden: () => document.hidden,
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
    if (!document.hidden) store.wake()
  }
  window.addEventListener('online', wake, { signal })
  window.addEventListener('focus', wake, { signal })
  document.addEventListener('visibilitychange', wake, { signal })
  document.addEventListener(
    'keydown',
    (event) => {
      if (!isUndo(event) || event.defaultPrevented || isTyping(event.target) || isCovered()) return
      event.preventDefault()
      const words = store.undo()
      say(words === null ? 'There is nothing left to undo.' : `Undone: ${words}`)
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
  const stops = [writeTo(store), look.tieTo(store), seals.tieTo(store)]

  return {
    ...store,
    close() {
      page.abort()
      for (const stop of stops) stop()
      store.close()
    },
  }
}
