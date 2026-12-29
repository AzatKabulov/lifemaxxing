import {
  projectsOf,
  repeatingOf,
  restingProjectsOf,
  TASK_LISTS,
  taskListsOf,
  todayOf,
  type Item,
  type ProjectWithSteps,
  type TaskGroup,
  type TaskList,
  type World,
} from '@lifemaxxxing/core'
import { useNavigate } from '@tanstack/react-router'
import { SlidersHorizontal } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { projectIcon, ProjectSheet } from '../cards/ProjectSheet.tsx'
import { LineSheet } from '../day/LineSheet.tsx'
import { hasLostFocus } from '../day/useWalk.ts'
import { Bar } from '../parts/Bars.tsx'
import { Button } from '../parts/Button.tsx'
import { Card } from '../parts/Card.tsx'
import { Pills } from '../parts/Pills.tsx'
import { AddTask } from './AddTask.tsx'
import { DayBoard } from './DayBoard.tsx'
import { ProjectList } from './ProjectList.tsx'
import { TaskRows } from './TaskRows.tsx'
import { isTaskList, useOpenList } from './useOpenList.ts'
import { useTaskActs } from './useTaskActs.ts'
import { useTaskDrag } from './useTaskDrag.ts'

const NAMES: Record<TaskList, string> = { inbox: 'Inbox', today: 'Today', ahead: 'Coming up', done: 'Done' }
const EMPTY: Record<TaskList | 'project', string> = {
  inbox: 'Nothing waits here. What you type above without a day comes into this list.',
  today: 'Nothing is left for today.',
  ahead: 'Nothing is planned yet. Drag a task onto a day, or type "Dentist on Friday".',
  done: 'What you tick shows up here.',
  project: 'What is the first small step? Type it above.',
}

const byText = (a: string, b: string) => Number(a > b) - Number(a < b)

/** The steps of a project: what is open first, then what repeats, then what is done, the newest on top. */
function groupsOf({ steps }: ProjectWithSteps, repeating: readonly Item[]): TaskGroup[] {
  const open = steps.filter(({ status }) => status === 'open')
  const done = steps.filter(({ status }) => status === 'done').toSorted((a, b) => byText(b.done_at ?? '', a.done_at ?? ''))
  return [
    { key: 'all', items: open },
    { key: 'repeats', items: repeating },
    { key: 'done', items: done },
  ].filter(({ items }) => items.length > 0)
}

const countOf = (groups: readonly TaskGroup[]) => groups.reduce((sum, { items }) => sum + items.length, 0)

/** The big list with its pills, the days to drag onto, and the projects. */
export function TaskLists({ world }: { world: World }) {
  const [wanted, open] = useOpenList()
  const navigate = useNavigate()
  const acts = useTaskActs(world)
  const { shown } = acts
  const lists = useMemo(() => taskListsOf(shown), [shown])
  const projects = useMemo(() => [...projectsOf(shown.rows), ...restingProjectsOf(shown.rows)], [shown])

  const part = useMemo(() => projects.find(({ project }) => project.id === wanted), [projects, wanted])
  const project = part?.project
  // An address can name a project that is gone.
  const list = project || isTaskList(wanted) ? wanted : 'inbox'
  const groups = useMemo(() => (part ? groupsOf(part, repeatingOf(shown, part.project.id)) : lists[isTaskList(list) ? list : 'inbox']), [part, shown, lists, list])

  const drag = useTaskDrag(world, acts.plan)
  const [added, setAdded] = useState<string | null>(null)
  /** The task and the project whose sheets are open. */
  const [opened, setOpened] = useState<string | null>(null)
  const [openedProject, setOpenedProject] = useState<string | null>(null)

  // What had the keys before a sheet can be gone when it closes.
  const card = useRef<HTMLDivElement>(null)
  const isOpen = opened !== null || openedProject !== null
  const wasOpen = useRef(false)
  useEffect(() => {
    if (!isOpen && wasOpen.current && hasLostFocus()) card.current?.querySelector<HTMLElement>('[data-line] [tabindex="0"], .field')?.focus()
    wasOpen.current = isOpen
  }, [isOpen])

  const options = [
    ...TASK_LISTS.map((key) => {
      const count = key === 'done' ? 0 : countOf(lists[key])
      return {
        key,
        name: (
          <>
            {NAMES[key]}
            {count > 0 && <small>{count}</small>}
          </>
        ),
      }
    }),
    ...(project ? [{ key: project.id, name: <>{projectIcon(project, 'size-5')}{project.name}</> }] : []),
  ]

  return (
    <>
      <div className="cards cards-tasks">
        <Card label="Lists" className="task-card">
          <div ref={card} className="task-box">
            <Pills label="Which list" options={options} value={list} onChange={open} />
            {part && (
              <div className="task-project">
                <Bar label={`${part.project.name}, steps done`} value={part.steps.length > 0 ? part.done / part.steps.length : 0} />
                <span>
                  {part.done} of {part.steps.length}
                </span>
                <Button onClick={() => setOpenedProject(part.project.id)}>
                  <SlidersHorizontal className="size-4.5" /> Change
                  <span className="sr-only"> {part.project.name}</span>
                </Button>
              </div>
            )}
            {list !== 'done' && <AddTask key={list} world={world} list={project ? 'inbox' : (list as TaskList)} project={project ?? null} onAdd={setAdded} />}
            <TaskRows
              world={world}
              list={list}
              label={project?.name ?? NAMES[list as TaskList]}
              groups={groups}
              inProject={project !== undefined}
              acts={acts}
              drag={drag}
              onOpen={setOpened}
              added={added}
              empty={EMPTY[project ? 'project' : (list as TaskList)]}
            />
          </div>
        </Card>
        <div className="task-side">
          <DayBoard
            world={world}
            over={drag.over}
            isHolding={drag.held?.leaves === 'no'}
            onOpen={(day) => void navigate({ to: '/', search: day === todayOf(world) ? {} : { day } })}
          />
          <ProjectList world={world} open={list} onOpen={open} onNew={setOpenedProject} />
        </div>
      </div>
      <LineSheet world={world} id={opened} onClose={() => setOpened(null)} />
      <ProjectSheet world={world} id={openedProject} onClose={() => setOpenedProject(null)} />
    </>
  )
}
