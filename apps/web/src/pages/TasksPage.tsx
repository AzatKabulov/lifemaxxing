import '../look/tasks.css'
import { usePlannerState } from '../planner/usePlanner.ts'
import { useWorld } from '../planner/useWorld.ts'
import { Waiting } from '../planner/Waiting.tsx'
import { PageHead } from '../shell/PageHead.tsx'
import { TaskLists } from '../tasks/TaskLists.tsx'

/** Everything to do: what has no day yet, what is for today, what comes, by project, and what is done. */
export function TasksPage() {
  const world = useWorld()
  const isThere = usePlannerState(({ rows }) => rows !== null)
  return (
    <>
      <PageHead title="Tasks" />
      {isThere ? (
        <TaskLists world={world} />
      ) : (
        <Waiting>
          <div className="cards cards-tasks">
            <div className="card quiet" />
            <div className="task-side">
              <div className="card quiet" />
              <div className="card quiet" />
            </div>
          </div>
        </Waiting>
      )}
    </>
  )
}
