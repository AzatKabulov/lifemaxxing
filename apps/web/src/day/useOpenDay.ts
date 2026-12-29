import type { Day } from '@lifemaxxxing/core'
import { useNavigate, useSearch } from '@tanstack/react-router'
import { useCallback, useState } from 'react'

/** The day that is open. It stands in the address, so back, forward and reload work. Without one it is always today. */
export function useOpenDay(today: Day): [day: Day, open: (day: Day) => void] {
  const search = useSearch({ from: '/', shouldThrow: false })
  // While this page fades away, the address already belongs to the next one.
  const [shown, setShown] = useState(search)
  if (search && search !== shown) setShown(search)

  const navigate = useNavigate()
  const open = useCallback(
    (day: Day) => void navigate({ to: '/', search: day === today ? {} : { day } }),
    [navigate, today],
  )
  return [shown?.day ?? today, open]
}
