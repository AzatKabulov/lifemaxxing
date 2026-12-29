import { changeNight, nightWith, sleepGoalOn, type Day, type World } from '@lifemaxxxing/core'
import { Dial } from '../parts/Dial.tsx'
import { useAct } from '../planner/useAct.ts'

/** How long the night was. It is the same night as on the sleep card, and its times go along. */
export function SleepStep({ world, day, onMove }: { world: World; day: Day; onMove: () => void }) {
  const { act } = useAct()
  const { rows } = world
  return (
    <div className="mx-auto max-w-[32rem]">
      <Dial
        label="Sleep"
        minutes={nightWith(rows, { day }).minutes}
        goal={sleepGoalOn(rows, day)}
        onMove={onMove}
        onChange={(value) => act('Sleep saved', (now) => changeNight(now, { day, minutes: value, source: 'check_in' }))}
      />
    </div>
  )
}
