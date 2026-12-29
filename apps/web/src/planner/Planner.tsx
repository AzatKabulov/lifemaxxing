import type { Server, Store } from '@lifemaxxxing/data'
import { useState, useSyncExternalStore, type ReactNode } from 'react'
import { openPlanner } from './open.ts'
import { PlannerContext } from './usePlanner.ts'

interface PlannerProps {
  userId: string
  server: Server
  children: ReactNode
}

/** The planner is open exactly as long as somebody looks at it. */
function whileWatched(open: () => Store) {
  let planner: Store | null = null
  return {
    read: () => planner,
    subscribe: (tell: () => void) => {
      const opened = open()
      planner = opened
      tell()
      return () => {
        opened.close()
        planner = null
      }
    },
  }
}

/** Everything inside can use the planner of this person. For someone else, it needs another `key`. */
export function Planner({ userId, server, children }: PlannerProps) {
  const [{ read, subscribe }] = useState(() => whileWatched(() => openPlanner(userId, server)))
  const planner = useSyncExternalStore(subscribe, read)
  return planner && <PlannerContext value={planner}>{children}</PlannerContext>
}
