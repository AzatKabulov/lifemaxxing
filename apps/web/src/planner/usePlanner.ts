import type { State, Store } from '@lifemaxxxing/data'
import { createContext, use, useSyncExternalStore } from 'react'

export const PlannerContext = createContext<Store | null>(null)

/** The planner of the owner: everything in it, and the way to change it. */
export function usePlanner(): Store {
  const planner = use(PlannerContext)
  if (!planner) throw new Error('There is no planner around this part of the page')
  return planner
}

/** One thing about the planner. The page is only drawn again when this thing changes. */
export function usePlannerState<Part>(pick: (state: State) => Part): Part {
  const { subscribe, read } = usePlanner()
  return useSyncExternalStore(subscribe, () => pick(read()))
}
