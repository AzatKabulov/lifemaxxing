import { useCallback, useEffect, useRef, useState } from 'react'
import { hasLostFocus } from '../day/useWalk.ts'
import type { HabitTarget } from './habitDraft.ts'

/**
 * What a card has open in the `HabitSheet`. `plus` belongs on the button of the card that adds one: when the sheet
 * closes and the line that had the keys is gone, they go on from there and not from the start of the page.
 */
export function useOpened() {
  const [open, setOpen] = useState<HabitTarget | null>(null)
  const onClose = useCallback(() => setOpen(null), [])
  const plus = useRef<HTMLButtonElement>(null)

  const isOpen = open !== null
  const wasOpen = useRef(false)
  useEffect(() => {
    if (!isOpen && wasOpen.current && hasLostFocus()) plus.current?.focus({ preventScroll: true })
    wasOpen.current = isOpen
  }, [isOpen])

  return { open, setOpen, onClose, plus }
}
