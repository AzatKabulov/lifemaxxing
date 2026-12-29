import { amountOn, targetOn, type Day, type MetricKey, type World } from '@lifemaxxxing/core'
import type { Step } from '@lifemaxxxing/data'
import { useMemo, type RefObject } from 'react'
import { burst } from '../look/effects.ts'
import { useAct, type Make } from '../planner/useAct.ts'

export interface Reaching {
  metric: MetricKey
  /** What shines when this step reaches the goal: the dot number in it, or all of it. */
  number: RefObject<Element | null>
  words: string
  make: Make
}

const isMet = ({ rows }: World, metric: MetricKey, day: Day) => {
  const goal = targetOn(rows, metric, day)?.value
  return goal !== undefined && (amountOn(rows, metric, day) ?? 0) >= goal
}

/** Counts something, and lets its number shine once when that reaches the goal of today. */
export function useReach(day: Day, today: Day) {
  const { act } = useAct()
  return useMemo(
    () =>
      ({ metric, number, words, make }: Reaching): Step | null => {
        let isReached = false
        const step = act((before, after) => {
          isReached = !isMet(before, metric, day) && isMet(after, metric, day)
          return words
        }, make)
        if (step && isReached && day === today && number.current) burst(number.current.querySelector('.digits') ?? number.current)
        return step
      },
    [act, day, today],
  )
}
