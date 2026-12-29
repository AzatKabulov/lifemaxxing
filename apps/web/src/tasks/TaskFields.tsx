import { projectsOf, type Item, type ItemFields, type World } from '@lifemaxxxing/core'
import { useId, useRef } from 'react'
import { projectIcon } from '../cards/ProjectSheet.tsx'
import { Button } from '../parts/Button.tsx'
import { Caption } from '../parts/Field.tsx'
import { Pills } from '../parts/Pills.tsx'

interface TaskFieldsProps {
  world: World
  /** The task as it would be saved. */
  shown: Item
  onChange: (fields: ItemFields) => void
}

/** While a year is typed, it is 0002 for a moment. That is no day to keep. */
const isYear = (day: string) => day >= '2000' && day < '2200'

/** Until when it has to be done. That is something else than the day on which it is planned. */
export function DueField({ shown, onChange }: Omit<TaskFieldsProps, 'world'>) {
  const id = useId()
  const field = useRef<HTMLInputElement>(null)
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-lg text-soft">
        Due
      </label>
      <div className="flex items-center gap-3">
        <input
          ref={field}
          id={id}
          type="date"
          className="field w-auto flex-1"
          defaultValue={shown.due_day ?? ''}
          onChange={({ target }) => {
            if (target.value === '' ? !target.validity.badInput : isYear(target.value)) onChange({ due_day: target.value || null })
          }}
        />
        {shown.due_day && (
          <Button
            onClick={() => {
              field.current!.value = ''
              field.current!.focus()
              onChange({ due_day: null })
            }}
          >
            No due day
          </Button>
        )}
      </div>
    </div>
  )
}

/** Which project it is a step of. */
export function ProjectPills({ world: { rows }, shown, onChange }: TaskFieldsProps) {
  const active = projectsOf(rows).map(({ project }) => project)
  const own = rows.projects.get(shown.project_id ?? '')
  const all = own && !own.deleted_at && !active.includes(own) ? [...active, own] : active
  if (all.length === 0) return null
  const options = all.map((project) => ({
    key: project.id,
    name: (
      <>
        {projectIcon(project, 'size-[1.1em]')}
        {project.name}
      </>
    ),
  }))
  return (
    <div>
      <Caption aria-hidden="true">Project</Caption>
      <Pills
        label="Project"
        options={[{ key: 'none', name: 'None' }, ...options]}
        value={own && all.includes(own) ? own.id : 'none'}
        onChange={(key) => onChange({ project_id: key === 'none' ? null : key })}
      />
    </div>
  )
}
