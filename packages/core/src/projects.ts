import { addItem, changeItem, finishItem, oneLine } from './actions.ts'
import { add, apply, set, type Action, type Tables } from './changes.ts'
import { todayOf } from './day.ts'
import { usualOf } from './known.ts'
import { removeFromHere } from './repeat-actions.ts'
import { isSeries, occurrenceOf } from './repeat.ts'
import type { Item, Project } from './rows.ts'
import type { Day } from './time.ts'

// Bigger things with steps. A step is an item with a project: without a day it waits here, with one it is a line too.

const LONGEST = { name: 120, icon: 40 }
const MOST_NEXT = 3

export interface ProjectWithSteps {
  project: Project
  /** All of them, done or not, in the order in which they were added. */
  steps: readonly Item[]
  done: number
  /** The next open ones. */
  next: readonly Item[]
}

const byText = (a: string, b: string) => Number(a > b) - Number(a < b)
const byPlace = (a: Project, b: Project) => a.sort - b.sort || byText(a.created_at, b.created_at) || byText(a.id, b.id)
/** `sort` starts again on every day, so it only decides between steps that were added at the same moment. */
const byAge = (a: Item, b: Item) => byText(a.created_at, b.created_at) || a.sort - b.sort || byText(a.id, b.id)

function withSteps(rows: Tables, isWanted: (project: Project) => boolean): ProjectWithSteps[] {
  const projects = [...rows.projects.values()].filter((project) => !project.deleted_at && isWanted(project)).toSorted(byPlace)
  const all = new Map(projects.map(({ id }): [string, Item[]] => [id, []]))
  for (const item of rows.items.values()) {
    // What repeats is never finished, so it is no step on the way to the end.
    if (isSeries(item) || occurrenceOf(rows, item.id)) continue
    if (item.project_id && !item.deleted_at && !item.parent_id && item.status !== 'dropped') all.get(item.project_id)?.push(item)
  }
  return projects.map((project) => {
    const steps = all.get(project.id)!.toSorted(byAge)
    const open = steps.filter(({ status }) => status === 'open')
    return { project, steps, done: steps.length - open.length, next: open.slice(0, MOST_NEXT) }
  })
}

/** What the owner is working on. */
export const projectsOf = (rows: Tables): ProjectWithSteps[] => withSteps(rows, ({ status }) => status === 'active')

/** Paused or done. They are not on the card, but they can be found there and begin again. */
export const restingProjectsOf = (rows: Tables): ProjectWithSteps[] => withSteps(rows, ({ status }) => status !== 'active')

const findProject = (rows: Tables, id: string): Project | undefined => {
  const project = rows.projects.get(id)
  return project?.deleted_at ? undefined : project
}

export type ProjectFields = Partial<Pick<Project, 'name' | 'icon' | 'area_id' | 'status'>>

/** An empty name is no name: the old one stays. */
function tidy({ name, icon, ...fields }: ProjectFields): ProjectFields {
  const words = name === undefined ? '' : oneLine(name, LONGEST.name)
  return { ...fields, ...(words && { name: words }), ...(icon !== undefined && { icon: oneLine(icon, LONGEST.icon) }) }
}

export const addProject: Action<ProjectFields & { name: string }> = (world, fields) => {
  const project = tidy(fields)
  const last = Math.max(0, ...[...world.rows.projects.values()].map(({ sort }) => sort))
  return project.name ? [add(world, 'projects', { ...project, sort: last + 1 })] : []
}

export const changeProject: Action<ProjectFields & { id: string }> = (world, { id, ...fields }) => {
  const project = findProject(world.rows, id)
  return project ? set('projects', project, tidy(fields)) : []
}

/** Its open steps go with it. Finished ones stay in their days: what was done was done. */
export const removeProject: Action<{ id: string }> = (world, { id }) => {
  const project = findProject(world.rows, id)
  if (!project) return []
  const open = [...world.rows.items.values()].filter((item) => item.project_id === id && item.status === 'open')
  return [
    ...set('projects', project, { deleted_at: world.now.toISOString() }),
    ...open.flatMap((item) => removeFromHere(world, { id: item.id })),
  ]
}

export const addStep: Action<{ project_id: string; title: string }> = (world, { project_id, title }) => {
  const project = findProject(world.rows, project_id)
  if (!project) return []
  const usual = usualOf(world.rows, title)
  return addItem(world, { ...usual, title, project_id, area_id: project.area_id ?? usual.area_id })
}

/**
 * Ticks a step on its project, where only the day that is open counts. A step that was planned for another day
 * was done on this one, so it moves here and leaves its old time behind.
 */
export const finishStep: Action<{ id: string; day: Day }> = (world, { id, day }) => {
  const item = world.rows.items.get(id)
  if (item?.status !== 'open' || day > todayOf(world)) return []
  const moved = item.day === day ? [] : changeItem(world, { id, day, timing: 'anytime' })
  return [...moved, ...finishItem({ ...world, rows: apply(world.rows, moved) }, { id })]
}
