import type { Day } from '@lifemaxxing/core'
import { useNavigate, useSearch } from '@tanstack/react-router'
import { useMemo, useState } from 'react'

/**
 * The note that is open. It stands in the address, so back, forward and reload work. An id that has no note yet is a new
 * one: it is kept with its first word. `day` is the day a new one is for.
 */
export function useOpenNote() {
  const search = useSearch({ from: '/notes', shouldThrow: false })
  // While this page fades away, the address already belongs to the next one.
  const [shown, setShown] = useState(search)
  if (search && search !== shown) setShown(search)

  const navigate = useNavigate()
  const go = useMemo(
    () => ({
      open: (note: string) => void navigate({ to: '/notes', search: { note } }),
      start: () => void navigate({ to: '/notes', search: { note: crypto.randomUUID() } }),
      /** A note without a word is nowhere yet, so its day waits here. */
      setDay: (note: string, day: Day | null) => void navigate({ to: '/notes', search: { note, day: day ?? undefined }, replace: true }),
    }),
    [navigate],
  )
  return { id: shown?.note, day: shown?.day ?? null, ...go }
}
