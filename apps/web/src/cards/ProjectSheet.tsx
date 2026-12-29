import { addProject, changeProject, removeProject, rowId, type Project, type ProjectFields, type World } from '@lifemaxxxing/core'
import { useId, useRef } from 'react'
import { Button } from '../parts/Button.tsx'
import { Caption, Field } from '../parts/Field.tsx'
import { iconNamed } from '../parts/icons.ts'
import { Sheet } from '../parts/Layer.tsx'
import { Pills } from '../parts/Pills.tsx'
import { useDraft } from '../parts/useDraft.ts'
import { useAct } from '../planner/useAct.ts'

/** Opens the sheet empty, for a project that isn't there yet. */
export const NEW_PROJECT = 'new'

/** The first one stands for "nothing picked". */
const ICONS = [
  ['folder', 'Folder'],
  ['book', 'Book'],
  ['briefcase', 'Work'],
  ['camera', 'Camera'],
  ['code', 'Code'],
  ['gift', 'Gift'],
  ['hammer', 'Hammer'],
  ['house', 'House'],
  ['music', 'Music'],
  ['palette', 'Paint'],
  ['plane', 'Plane'],
  ['sprout', 'Plant'],
] as const

/** Its picture. As long as none was picked, it is a folder. */
export function projectIcon({ icon }: Pick<Project, 'icon'>, size = 'size-6') {
  const Icon = iconNamed(icon || ICONS[0][0])
  return <Icon className={size} />
}

const STATUSES = [
  { key: 'active', name: 'Active' },
  { key: 'paused', name: 'Paused' },
  { key: 'done', name: 'Done' },
] as const

/** What a change did, for a message: "Kitchen is paused now". */
const changeWords = (before: Project, now: Project) => (before.status === now.status ? `${now.name} changed` : `${now.name} is ${now.status} now`)

interface ProjectSheetProps {
  world: World
  /** The one that is open, `NEW_PROJECT` for an empty sheet, or null. */
  id: string | null
  onClose: () => void
}

/** Everything about one project. A new one is added as soon as the sheet closes with a name in it. */
export function ProjectSheet({ world, id, onClose }: ProjectSheetProps) {
  const { act, tell } = useAct()
  const form = useId()
  const isNew = id === NEW_PROJECT
  const project = id === null ? undefined : world.rows.projects.get(id)
  const isThere = isNew || (project !== undefined && !project.deleted_at)
  /** A new one that was kept already, because the page was hidden while its sheet was open. */
  const made = useRef<string | null>(null)

  const { fields, setFields, close, drop, onSubmit } = useDraft<ProjectFields>({
    id,
    isThere,
    onClose: () => {
      made.current = null
      onClose()
    },
    save(next, says) {
      const known = isNew ? made.current : id
      const words = (_: World, after: World) => {
        const now = after.rows.projects.get(known ?? '')
        return now && project ? changeWords(project, now) : `${next.name?.trim()} added`
      }
      const step = (says ? tell : act)(words, (now) => {
        if (known) return changeProject(now, { id: known, ...next })
        return next.name ? addProject(now, { ...next, name: next.name }) : []
      })
      if (isNew && step) made.current ??= rowId(step.changes[0]!)
    },
  })

  const shown = { name: '', icon: '', area_id: null, status: 'active' as const, ...project, ...fields }
  const icons = ICONS.map(([key, name]) => ({
    key,
    name: (
      <>
        {projectIcon({ icon: key }, 'size-5')}
        <span className="sr-only">{name}</span>
      </>
    ),
  }))
  const areas = [...world.rows.areas.values()]
    .toSorted((a, b) => a.sort - b.sort)
    .map(({ id: key, name, icon }) => {
      const Icon = iconNamed(icon)
      return {
        key,
        name: (
          <>
            <Icon className="size-[1.1em]" />
            {name}
          </>
        ),
      }
    })

  return (
    <Sheet
      open={isThere && id !== null}
      onClose={close}
      title={isNew ? 'New project' : (project?.name ?? '')}
      actions={
        <>
          {project && (
            <Button
              onClick={() => {
                tell(`${project.name} removed`, (now) => removeProject(now, { id: project.id }))
                drop()
              }}
            >
              Remove
            </Button>
          )}
          <Button kind="strong" type="submit" form={form} className="ml-auto">
            {isNew ? 'Add' : 'OK'}
          </Button>
        </>
      }
    >
      <form key={id} id={form} className="grid gap-5" onSubmit={onSubmit}>
        <Field
          label="Name"
          autoComplete="off"
          // oxlint-disable-next-line jsx-a11y/no-autofocus -- an empty sheet is there to type a name
          autoFocus={isNew}
          maxLength={120}
          placeholder={project?.name ?? 'Paint the kitchen'}
          value={shown.name}
          onChange={(event) => setFields({ ...fields, name: event.target.value })}
        />
        {project && (
          <div>
            <Caption aria-hidden="true">Now it is</Caption>
            <Pills label="Now it is" options={STATUSES} value={shown.status} onChange={(status) => setFields({ ...fields, status })} />
          </div>
        )}
        <div className="icon-pills">
          <Caption aria-hidden="true">Icon</Caption>
          <Pills
            label="Icon"
            options={icons}
            value={(shown.icon || ICONS[0][0]) as (typeof ICONS)[number][0]}
            onChange={(icon) => setFields({ ...fields, icon })}
          />
        </div>
        <div>
          <Caption aria-hidden="true">Life area</Caption>
          <Pills
            label="Life area"
            options={[{ key: 'none', name: 'None' }, ...areas]}
            value={shown.area_id ?? 'none'}
            onChange={(key) => setFields({ ...fields, area_id: key === 'none' ? null : key })}
          />
        </div>
      </form>
    </Sheet>
  )
}
