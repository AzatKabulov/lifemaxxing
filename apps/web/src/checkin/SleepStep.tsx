import { lastLogOn, setMetric, targetOn, type Day, type World } from '@lifemaxxing/core'
import { Dial } from '../parts/Dial.tsx'
import { useAct } from '../planner/useAct.ts'

/** As long as no goal was set: 7 to 9 hours. */
const USUAL = { from: 7 * 60, to: 9 * 60 }

/** How long the night was. It is the same number as on the sleep card. */
export function SleepStep({ world, day, onMove }: { world: World; day: Day; onMove: () => void }) {
  const { act } = useAct()
  const { rows } = world
  const target = targetOn(rows, 'sleep_min', day)
  const goal = target ? { from: target.value, to: target.value_to ?? target.value + USUAL.to - USUAL.from } : USUAL
  return (
    <div className="mx-auto max-w-[32rem]">
      <Dial
        label="Sleep"
        minutes={lastLogOn(rows, 'sleep_min', day)?.value ?? null}
        goal={goal}
        onMove={onMove}
        onChange={(value) => act('Sleep saved', (now) => setMetric(now, { metric: 'sleep_min', value, day, source: 'check_in' }))}
      />
    </div>
  )
}
