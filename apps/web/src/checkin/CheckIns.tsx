import type { World } from '@lifemaxxxing/core'
import { Button } from '../parts/Button.tsx'
import { Card } from '../parts/Card.tsx'
import { Wide } from '../parts/Layer.tsx'
import type { CheckIns as Both } from './useCheckIn.ts'
import { useCalm } from './useCalm.ts'

/** The way back into a check-in that was left. It stands next to the title of Today. */
export function CheckInButton({ stands, open }: Both) {
  if (stands.morning === 'opens' || stands.morning === 'waits') return <Button onClick={() => open('morning')}>Morning check-in</Button>
  return stands.evening === 'waits' && <Button onClick={() => open('evening')}>Close my day</Button>
}

/** Invites in the evening, at the top of Today. */
export function EveningCard({ stands, open, putOff }: Both) {
  const isThere = useCalm(stands.evening === 'opens')
  return (
    isThere && (
      <Card label="Evening check-in" className="evening-card">
        <p>
          Your day is nearly over. <span>Close it in a minute.</span>
        </p>
        <div>
          <Button kind="strong" onClick={() => open('evening')}>
            Close my day
          </Button>
          <Button kind="quiet" onClick={() => putOff('evening')}>
            Not today
          </Button>
        </div>
      </Card>
    )
  )
}

const NAMES = { morning: 'Morning check-in', evening: 'Evening check-in' }

/** The check-in that is open, over everything. */
export function CheckInOver({ world, opened, go, leave }: Both & { world: World }) {
  return (
    <Wide open={opened !== null} title={opened ? NAMES[opened.which] : ''} onClose={leave}>
      {opened && <opened.View world={world} day={opened.day} step={opened.step} onStep={go} onLeave={leave} />}
    </Wide>
  )
}
