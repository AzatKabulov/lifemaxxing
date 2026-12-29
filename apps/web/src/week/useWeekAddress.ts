import type { Day } from '@lifemaxxxing/core'
import { useNavigate, useSearch } from '@tanstack/react-router'
import { useMemo, useState } from 'react'

export type WeekView = 'week' | 'month'

/**
 * What is open on this page: a day with its week or month, and only some areas. All of it stands in the address, so back,
 * forward and reload work. Without a day it is always today.
 */
export function useWeekAddress(today: Day) {
  const search = useSearch({ from: '/week', shouldThrow: false })
  // While this page fades away, the address already belongs to the next one.
  const [shown, setShown] = useState(search ?? {})
  if (search && search !== shown) setShown(search)
  const { day = today, areas } = shown
  const view: WeekView = shown.view ?? 'week'

  const navigate = useNavigate()
  const acts = useMemo(
    () => ({
      goTo: (day: Day) => void navigate({ to: '/week', search: (now) => ({ ...now, day: day === today ? undefined : day }) }),
      show: (view: WeekView) => void navigate({ to: '/week', search: (now) => ({ ...now, view: view === 'month' ? view : undefined }) }),
      // Going back leads to another week, and not through every click on an area.
      pick: (areas: readonly string[]) =>
        void navigate({ to: '/week', search: (now) => ({ ...now, areas: areas.join() || undefined }), replace: true }),
    }),
    [navigate, today],
  )
  return { day, view, areas: useMemo(() => areas?.split(',') ?? [], [areas]), ...acts }
}
