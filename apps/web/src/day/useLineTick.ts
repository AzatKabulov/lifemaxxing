import { habitOn, NOT_YET, tickLine, type Day, type Line, type World } from '@lifemaxxxing/core'
import { useHabitActs } from '../cards/useHabitActs.ts'
import { say } from '../parts/messages.ts'
import { useAct } from '../planner/useAct.ts'
import { useLineActs } from './useLineActs.ts'

/** Ticks a line, whatever stands behind it. Gives back false when it can't be ticked, and then it has said why. */
export function useLineTick(world: World, day: Day, today: Day) {
  const { act } = useAct()
  const items = useLineActs()
  const habits = useHabitActs(day, today)
  return (line: Line, done: boolean): boolean => {
    if (line.item) return items.tick(line.item, done) !== null
    const [habit, ...others] = line.habits
    if (habit && others.length === 0) return habits.tick(habitOn(world.rows, habit, day, today), done)
    if (day > today) {
      say(NOT_YET)
      return false
    }
    return act(`${line.title} ${done ? 'taken' : 'not taken'}`, (now) => tickLine(now, { line, day, done })) !== null
  }
}
