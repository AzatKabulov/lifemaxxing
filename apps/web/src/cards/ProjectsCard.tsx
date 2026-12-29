import {
  addStep,
  clockWords,
  dayWords,
  finishStep,
  NOT_YET,
  projectsOf,
  restingProjectsOf,
  type Day,
  type Item,
  type Project,
  type ProjectWithSteps,
  type World,
} from '@lifemaxxxing/core'
import type { Step } from '@lifemaxxxing/data'
import { ChevronRight, FolderOpen, Plus } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { flushSync } from 'react-dom'
import { LineSheet } from '../day/LineSheet.tsx'
import { useLineActs } from '../day/useLineActs.ts'
import { hasLostFocus, lineOf, useWalk } from '../day/useWalk.ts'
import { Bar } from '../parts/Bars.tsx'
import { Button, RoundButton } from '../parts/Button.tsx'
import { Card } from '../parts/Card.tsx'
import { CheckLine, useLinger } from '../parts/CheckLine.tsx'
import { SlidingLine } from '../parts/CheckList.tsx'
import { say } from '../parts/messages.ts'
import { useAct } from '../planner/useAct.ts'
import { usePlanner } from '../planner/usePlanner.ts'
import type { CardProps } from './card.ts'
import { NEW_PROJECT, projectIcon, ProjectSheet } from './ProjectSheet.tsx'

const MOST_STEPS = 3

/** Bigger things, each with the next small steps. */
export function ProjectsCard({ world, day, today }: CardProps) {
  const { rows } = world
  const projects = useMemo(() => projectsOf(rows), [rows])
  const resting = useMemo(() => restingProjectsOf(rows), [rows])
  const [opened, setOpened] = useState<string | null>(null)
  /** A step opens in the same sheet as a line. */
  const [openedStep, setOpenedStep] = useState<string | null>(null)
  const plus = useRef<HTMLButtonElement>(null)

  // What had the keys before a sheet can be gone when it closes.
  const isOpen = opened !== null || openedStep !== null
  const wasOpen = useRef(false)
  useEffect(() => {
    if (!isOpen && wasOpen.current && hasLostFocus()) plus.current?.focus({ preventScroll: true })
    wasOpen.current = isOpen
  }, [isOpen])

  return (
    <>
      <Card
        title="My projects"
        icon={<FolderOpen className="size-6" />}
        aside={
          <RoundButton ref={plus} label="New project" onClick={() => setOpened(NEW_PROJECT)}>
            <Plus className="size-4.5" />
          </RoundButton>
        }
      >
        {projects.length === 0 ? (
          <div className="projects-empty">
            <p className="card-hint">Something bigger, like "Paint the kitchen", gets easy in small steps.</p>
            <Button kind="strong" onClick={() => setOpened(NEW_PROJECT)}>
              New project
            </Button>
          </div>
        ) : (
          <div className="projects" data-ahead={day > today ? '' : undefined}>
            {projects.map((one) => (
              <ProjectPart
                key={one.project.id}
                world={world}
                day={day}
                today={today}
                onOpen={() => setOpened(one.project.id)}
                onOpenStep={setOpenedStep}
                {...one}
              />
            ))}
          </div>
        )}
        {resting.length > 0 && <Resting projects={resting.map(({ project }) => project)} onOpen={setOpened} />}
      </Card>
      <ProjectSheet world={world} id={opened} onClose={() => setOpened(null)} />
      <LineSheet world={world} id={openedStep} onClose={() => setOpenedStep(null)} />
    </>
  )
}

/** When a step is planned: "tomorrow 14:00". Without a day it only waits here. */
const whenWords = (world: World, { day, start_min }: Item) =>
  day && [dayWords(world, day), start_min !== null && clockWords(world.rows, start_min)].filter(Boolean).join(' ')

interface ProjectPartProps extends ProjectWithSteps {
  world: World
  day: Day
  today: Day
  onOpen: () => void
  onOpenStep: (id: string) => void
}

function ProjectPart({ world, day, today, project, steps, done, onOpen, onOpenStep }: ProjectPartProps) {
  const { act } = useAct()
  const planner = usePlanner()
  const lines = useLineActs()

  const waiting = useLinger(useMemo(() => steps.map(({ id, status }) => ({ id, done: status === 'done' })), [steps]))
  const shown = steps.filter(({ id, status }) => status === 'open' || waiting.has(id)).slice(0, MOST_STEPS)

  /** What was ticked here. A second click takes back all of it: then the step has no day again. */
  const ticked = useRef(new Map<string, Step>())
  /** Tells whether anything changed. Without a change there is nothing to celebrate. */
  const tick = (item: Item, isDone: boolean): boolean => {
    if (day > today) {
      say(NOT_YET)
      return false
    }
    const before = ticked.current.get(item.id)
    ticked.current.delete(item.id)
    if (!isDone) return (before && planner.undo(before) !== null) || lines.tick(item, false) !== null
    const made = act(`${item.title} done`, (now) => finishStep(now, { id: item.id, day }))
    if (made) ticked.current.set(item.id, made)
    return made !== null
  }

  const box = useRef<HTMLDivElement>(null)
  const walk = useWalk(box, shown.map(({ id }) => id), [])
  const onKeyDown = (event: KeyboardEvent) => {
    const id = lineOf(event.target)
    if (!id || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return
    if (walk.go(event.key, id)) event.preventDefault()
  }

  return (
    <section className="project" aria-label={project.name}>
      <button type="button" className="project-head" onClick={onOpen}>
        {projectIcon(project)}
        <b>{project.name}</b>
        {steps.length > 0 && (
          <small>
            {done} of {steps.length}
          </small>
        )}
      </button>
      {steps.length > 0 && <Bar label={`${project.name}, steps done`} value={done / steps.length} />}
      {/* oxlint-disable-next-line jsx-a11y/no-static-element-interactions -- it only hears what the buttons inside it hear */}
      <div ref={box} onKeyDown={onKeyDown} onFocus={walk.onFocus} onBlur={walk.onBlur}>
        <ul className="relative">
          <AnimatePresence initial={false} mode="popLayout">
            {shown.map((item) => (
              <SlidingLine key={item.id} data-line={item.id} className="border-b border-line">
                <CheckLine
                  title={item.title}
                  done={item.status === 'done'}
                  note={whenWords(world, item)}
                  onToggle={(next) => tick(item, next)}
                  onOpen={() => onOpenStep(item.id)}
                />
              </SlidingLine>
            ))}
          </AnimatePresence>
        </ul>
        {shown.length === 0 && steps.length > 0 && <p className="project-done">Every step is done.</p>}
        <NewStep project={project} isFirst={steps.length === 0} />
      </div>
    </section>
  )
}

/** "+ Step" turns into a field. Enter adds one and waits for the next. */
function NewStep({ project, isFirst }: { project: Project; isFirst: boolean }) {
  const { tell } = useAct()
  const [text, setText] = useState<string | null>(null)
  const field = useRef<HTMLInputElement>(null)
  const plus = useRef<HTMLButtonElement>(null)

  const open = () => {
    flushSync(() => setText(''))
    field.current?.focus()
  }
  const close = () => {
    flushSync(() => setText(null))
    plus.current?.focus()
  }
  const add = () => {
    const title = text?.trim()
    if (title && tell(`${title} added`, (now) => addStep(now, { project_id: project.id, title }))) setText('')
  }
  const onAdd = () => {
    add()
    field.current?.focus()
  }
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.nativeEvent.isComposing) return
    if (event.key === 'Enter') add()
    else if (event.key === 'Escape') close()
  }

  if (text === null) {
    return (
      <Button ref={plus} className="new-step" onClick={open}>
        <Plus className="size-5" /> {isFirst ? 'First step' : 'Step'}
        <span className="sr-only"> for {project.name}</span>
      </Button>
    )
  }
  return (
    <div className="new-step-field">
      <input
        ref={field}
        className="field"
        aria-label={`New step for ${project.name}`}
        placeholder="One small step"
        enterKeyHint="done"
        autoComplete="off"
        maxLength={300}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={onKeyDown}
        onBlur={(event) => {
          if (!text && !event.currentTarget.parentElement?.contains(event.relatedTarget)) setText(null)
        }}
      />
      <RoundButton label="Add this step" kind="white" onClick={onAdd}>
        <Plus className="size-5" />
      </RoundButton>
    </div>
  )
}

/** Paused and done ones are folded away. A click opens their sheet, and there they can begin again. */
function Resting({ projects, onOpen }: { projects: readonly Project[]; onOpen: (id: string) => void }) {
  const [shows, setShows] = useState(false)
  const list = useId()
  return (
    <div className="mt-3">
      <button type="button" className="fold" aria-expanded={shows} aria-controls={list} onClick={() => setShows(!shows)}>
        <ChevronRight className="size-5" />
        Paused or done ({projects.length})
      </button>
      <ul id={list} hidden={!shows} className="projects">
        {projects.map((project) => (
          <li key={project.id}>
            <button type="button" className="project-head" onClick={() => onOpen(project.id)}>
              {projectIcon(project)}
              <b>{project.name}</b>
              <small>{project.status}</small>
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
