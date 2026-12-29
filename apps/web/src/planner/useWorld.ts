import { NO_ROWS, profileOf, type World } from '@lifemaxxxing/core'
import { useMemo } from 'react'
import { timezone, useNow } from '../now.ts'
import { usePlannerState } from './usePlanner.ts'

/**
 * The planner as it is right now, to show something of it. It is a new one after every change and every minute.
 * Before the rows are there, it is empty. To change something, use `useAct`: that always starts from the newest rows.
 */
export function useWorld(): World {
  const rows = usePlannerState((state) => state.rows) ?? NO_ROWS
  const now = useNow()
  return useMemo(
    () => ({ rows, now, timezone: timezone(), userId: profileOf(rows)?.user_id ?? '', newId: () => crypto.randomUUID() }),
    [rows, now],
  )
}
