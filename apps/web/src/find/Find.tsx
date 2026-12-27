import { Search } from 'lucide-react'
import { useEffect, useState, useSyncExternalStore, type ComponentType } from 'react'
import { RoundButton } from '../parts/Button.tsx'
import { isCovered } from '../parts/Layer.tsx'
import { say } from '../parts/messages.ts'
import type { FindBoxProps } from './FindBox.tsx'

let isOpen = false
const listeners = new Set<() => void>()
const setOpen = (next: boolean) => {
  isOpen = next
  for (const tell of listeners) tell()
}
const listen = (tell: () => void) => {
  listeners.add(tell)
  return () => listeners.delete(tell)
}

export const openFind = () => setOpen(true)
const closeFind = () => setOpen(false)

/** The first page doesn't wait for the box. It comes a moment later, so it is there when the keys are pressed. */
const SOON = 2500
const load = () => import('./FindBox.tsx').then(({ FindBox }) => FindBox)

/** One box on every page to add, find or go somewhere. Ctrl+K opens and closes it. */
export function Find({ path }: { path: string }) {
  const open = useSyncExternalStore(listen, () => isOpen)
  const [Box, setBox] = useState<ComponentType<FindBoxProps> | null>(null)

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'k' || !(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return
      // The browser would go to its own search.
      event.preventDefault()
      if (event.repeat) return
      // What is open in a sheet stays there. It is finished first.
      if (isOpen) closeFind()
      else if (!isCovered()) openFind()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [])

  useEffect(() => {
    if (Box) return
    const get = () =>
      load().then(
        (loaded) => setBox(() => loaded),
        () => {
          if (!isOpen) return
          closeFind()
          say('That did not load. Are you online?')
        },
      )
    if (open) void get()
    const timer = setTimeout(() => void get(), SOON)
    return () => clearTimeout(timer)
  }, [open, Box])

  return Box && <Box path={path} open={open} onClose={closeFind} />
}

export const FindButton = () => (
  <RoundButton label="Find or add (Ctrl+K)" aria-keyshortcuts="Control+K" onClick={openFind}>
    <Search className="size-5" />
  </RoundButton>
)
