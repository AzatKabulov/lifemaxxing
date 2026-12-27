import { Search } from 'lucide-react'
import { useEffect, useState, useSyncExternalStore, type ComponentType } from 'react'
import { RoundButton } from '../parts/Button.tsx'
import { isCovered } from '../parts/Layer.tsx'
import { say } from '../parts/messages.ts'
import type { FindBoxProps, Slot } from './FindBox.tsx'

interface State {
  isOpen: boolean
  /** Counts how often it was opened. */
  turn: number
  slot: Slot | null
}

let state: State = { isOpen: false, turn: 0, slot: null }
const listeners = new Set<() => void>()
const change = (next: State) => {
  state = next
  for (const tell of listeners) tell()
}
const listen = (tell: () => void) => {
  listeners.add(tell)
  return () => listeners.delete(tell)
}

/** With a slot it only adds something there. */
export const openFind = (slot: Slot | null = null) => change({ isOpen: true, turn: state.turn + 1, slot })
const closeFind = () => change({ ...state, isOpen: false })

/** The first page doesn't wait for the box. It comes a moment later, so it is there when the keys are pressed. */
const SOON = 2500
const load = () => import('./FindBox.tsx').then(({ FindBox }) => FindBox)

/** One box on every page to add, find or go somewhere. Ctrl+K opens and closes it. */
export function Find({ path }: { path: string }) {
  const { isOpen, turn, slot } = useSyncExternalStore(listen, () => state)
  const [Box, setBox] = useState<ComponentType<FindBoxProps> | null>(null)

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'k' || !(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return
      // The browser would go to its own search.
      event.preventDefault()
      if (event.repeat) return
      // What is open in a sheet stays there. It is finished first.
      if (state.isOpen) closeFind()
      else if (!isCovered()) openFind()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [])

  // Only its file comes ahead. Building it could disturb what the hand is doing just then, for example a drag.
  useEffect(() => {
    const timer = setTimeout(() => void load().catch(() => {}), SOON)
    return () => clearTimeout(timer)
  }, [])

  useEffect(() => {
    if (Box || !isOpen) return
    load().then(
      (loaded) => setBox(() => loaded),
      () => {
        if (!state.isOpen) return
        closeFind()
        say('That did not load. Are you online?')
      },
    )
  }, [isOpen, Box])

  return Box && <Box path={path} open={isOpen} turn={turn} slot={slot} onClose={closeFind} />
}

export const FindButton = () => (
  <RoundButton label="Find or add (Ctrl+K)" aria-keyshortcuts="Control+K" onClick={() => openFind()}>
    <Search className="size-5" />
  </RoundButton>
)
