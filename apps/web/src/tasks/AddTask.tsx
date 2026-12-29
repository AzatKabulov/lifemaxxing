import { addToList, occurrenceId, understandTask, type TaskList, type World } from '@lifemaxxxing/core'
import { Plus } from 'lucide-react'
import { useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { RoundButton } from '../parts/Button.tsx'
import { useAct } from '../planner/useAct.ts'

interface AddTaskProps {
  world: World
  /** The list that is open. A task typed in "Today" is for today. */
  list: TaskList
  /** Then it is a step of this project. */
  project: { id: string; name: string } | null
  onAdd: (id: string) => void
}

const HINT = 'Days, times and lengths are understood: "Call the bank tomorrow 10:00", "Taxes by Friday", "Water the plants every Sunday"'

/** Type a task, Enter adds it and waits for the next one. What was understood shows below the field first. */
export function AddTask({ world, list, project, onAdd }: AddTaskProps) {
  const { tell } = useAct()
  const id = useId()
  const field = useRef<HTMLInputElement>(null)
  const [text, setText] = useState('')
  const project_id = project?.id ?? null
  const typed = useMemo(() => ({ text, list, project_id }), [text, list, project_id])
  const { words } = useMemo(() => understandTask(world, typed), [world, typed])

  const add = () => {
    const step = tell(
      () => words ?? `${text.trim()} added`,
      (now) => addToList(now, typed),
    )
    if (!step) return
    setText('')
    const [added] = step.changes
    if (added?.op !== 'add' || added.table !== 'items') return
    // Of what repeats, its first day is what the list shows.
    const { id: made, repeat, day } = added.row
    onAdd(repeat && day ? occurrenceId(made, day) : made)
  }
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.nativeEvent.isComposing) return
    if (event.key === 'Enter') add()
    else if (event.key === 'Escape') setText('')
  }

  return (
    <div className="task-add">
      <div>
        <input
          ref={field}
          className="field"
          aria-label={project ? `New step for ${project.name}` : 'New task'}
          aria-describedby={`${id}-meant`}
          placeholder={project ? 'New step' : 'New task'}
          enterKeyHint="done"
          autoComplete="off"
          maxLength={300}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={onKeyDown}
        />
        <RoundButton
          label="Add"
          kind="white"
          onClick={() => {
            add()
            field.current?.focus()
          }}
        >
          <Plus className="size-5" />
        </RoundButton>
      </div>
      <p id={`${id}-meant`} data-meant={words ? '' : undefined} aria-live="polite">
        {words ?? HINT}
      </p>
    </div>
  )
}
