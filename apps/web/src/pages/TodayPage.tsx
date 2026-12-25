import { formatDay, greeting } from '@lifemaxxing/core'
import { useNow } from '../now.ts'
import { Card } from '../parts/Card.tsx'
import { ScoreRing } from '../parts/Rings.tsx'
import { usePlannerState } from '../planner/usePlanner.ts'
import { Waiting } from '../planner/Waiting.tsx'
import { ColorPicker } from '../shell/ColorPicker.tsx'
import { PageHead } from '../shell/PageHead.tsx'

export function TodayPage() {
  const { day, minutes } = useNow()
  const isThere = usePlannerState(({ rows }) => rows !== null)
  const [good, part] = greeting(minutes).split(' ')
  return (
    <>
      <PageHead
        small={formatDay(day)}
        title={
          <>
            {good} <b className="font-medium">{part}</b>
          </>
        }
      >
        <ColorPicker />
        <div className="flex items-center gap-[1.125rem] text-lg text-soft">
          Day score
          <ScoreRing score={null} />
        </div>
      </PageHead>
      {isThere ? (
        <div className="cards cards-narrow">
          <Card title="You're in">
            <p className="mt-3 text-xl leading-8 text-soft">Your planner is empty for now. Your day list comes next.</p>
          </Card>
        </div>
      ) : (
        <Waiting />
      )}
    </>
  )
}
