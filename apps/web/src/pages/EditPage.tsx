import type { CardKey, World } from '@lifemaxxxing/core'
import { CardRows } from '../edit/CardRows.tsx'
import { SmallToday } from '../edit/SmallToday.tsx'
import { useCardActs } from '../edit/useCardActs.ts'
import { useCardDrag } from '../edit/useCardDrag.ts'
import '../look/edit.css'
import { Card } from '../parts/Card.tsx'
import { usePlannerState } from '../planner/usePlanner.ts'
import { useWorld } from '../planner/useWorld.ts'
import { Waiting } from '../planner/Waiting.tsx'
import { PageHead } from '../shell/PageHead.tsx'

function Cards({ world }: { world: World }) {
  const acts = useCardActs()
  const drag = useCardDrag(world, acts.move)
  return (
    <div className="cards cards-edit">
      <Card title="Your cards">
        <CardRows world={world} acts={acts} drag={drag} />
      </Card>
      <Card title="Your Today" className="edit-look">
        <SmallToday rows={drag.seen} held={drag.held?.id as CardKey | undefined} />
      </Card>
    </div>
  )
}

/** Which cards Today has, in which order and size. */
export function EditPage() {
  const world = useWorld()
  const isThere = usePlannerState(({ rows }) => rows !== null)
  return (
    <>
      <PageHead title="Edit" />
      {isThere ? (
        <Cards world={world} />
      ) : (
        <Waiting>
          <div className="cards cards-edit">
            <div className="card quiet" />
            <div className="card quiet" />
          </div>
        </Waiting>
      )}
    </>
  )
}
