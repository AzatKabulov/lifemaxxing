import { projectsOf, restingProjectsOf, type ProjectWithSteps, type World } from '@lifemaxxxing/core'
import { ChevronRight, FolderOpen, Plus } from 'lucide-react'
import { useId, useMemo, useState } from 'react'
import { NEW_PROJECT, projectIcon } from '../cards/ProjectSheet.tsx'
import { Bar } from '../parts/Bars.tsx'
import { Button, RoundButton } from '../parts/Button.tsx'
import { Card } from '../parts/Card.tsx'

interface ProjectListProps {
  world: World
  /** The id of the project whose steps are open. */
  open: string
  onOpen: (id: string) => void
  /** Opens the sheet of a new one. */
  onNew: (id: typeof NEW_PROJECT) => void
}

/** All projects. A click shows the steps of one in the big list. */
export function ProjectList({ world, open, onOpen, onNew }: ProjectListProps) {
  const { rows } = world
  const projects = useMemo(() => projectsOf(rows), [rows])
  const resting = useMemo(() => restingProjectsOf(rows), [rows])
  const [shows, setShows] = useState(false)
  const list = useId()

  const one = ({ project, steps, done }: ProjectWithSteps, isResting = false) => (
    <li key={project.id}>
      <button type="button" className="project-row" aria-current={project.id === open ? 'true' : undefined} onClick={() => onOpen(project.id)}>
        {projectIcon(project)}
        <b>{project.name}</b>
        <small>{isResting ? project.status : steps.length > 0 && `${done} of ${steps.length}`}</small>
        {!isResting && steps.length > 0 && <Bar label={`${project.name}, steps done`} value={done / steps.length} />}
      </button>
    </li>
  )

  return (
    <Card
      title="My projects"
      icon={<FolderOpen className="size-6" />}
      className="task-projects"
      aside={
        <RoundButton label="New project" onClick={() => onNew(NEW_PROJECT)}>
          <Plus className="size-4.5" />
        </RoundButton>
      }
    >
      <div className="task-scroll">
        {projects.length === 0 && (
          <div className="projects-empty">
            <p className="card-hint">Something bigger, like "Paint the kitchen", gets easy in small steps.</p>
            <Button kind="strong" onClick={() => onNew(NEW_PROJECT)}>
              New project
            </Button>
          </div>
        )}
        <ul>{projects.map((project) => one(project))}</ul>
        {resting.length > 0 && (
          <>
            <button type="button" className="fold" aria-expanded={shows} aria-controls={list} onClick={() => setShows(!shows)}>
              <ChevronRight className="size-5" />
              Paused or done ({resting.length})
            </button>
            <ul id={list} hidden={!shows}>
              {resting.map((project) => one(project, true))}
            </ul>
          </>
        )}
      </div>
    </Card>
  )
}
