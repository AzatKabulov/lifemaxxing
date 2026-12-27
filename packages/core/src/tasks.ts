import { addItem, changeItem, finishItem } from './actions.ts'
import { apply, set, type Action, type Change, type Tables, type World } from './changes.ts'
import { placeLeftovers } from './checkins.ts'
import { byPlace, byText, groupOf, GROUPS, isStep, isThere, lifeMinutes, profileOf, todayOf } from './day.ts'
import { dueWords } from './due.ts'
import { usualOf } from './known.ts'
import type { Item } from './rows.ts'
import { addDays, type Day } from './time.ts'
import { understand } from './typing.ts'
import { partsOf, readDays, readTime, tidyText, type Typed } from './when.ts'
import { lengthWords } from './words.ts'

// The lists of the page "Tasks", and what can be done there. A task is an item like every line of a day.

// ---------------------------------------------------------------------------
// The lists
// ---------------------------------------------------------------------------
export const TASK_LISTS = ['inbox', 'today', 'ahead', 'done'] as const
export type TaskList = (typeof TASK_LISTS)[number]

/**
 * Where a task belongs. What is due or left over asks for today, even when it is planned for later. A step of a project
 * without any day is only in its project.
 */
function placeOf(rows: Tables, item: Item, today: Day): TaskList | 'project' | null {
  if (!isThere(item)) return null
  if (item.status === 'done') return 'done'
  const { day, due_day } = item
  if ((day !== null && day <= today) || (due_day !== null && due_day <= today)) return 'today'
  if (day !== null || due_day !== null) return 'ahead'
  return isStep(rows, item) ? 'project' : 'inbox'
}

export const listOf = (world: World, item: Item): TaskList | 'project' | null => placeOf(world.rows, item, todayOf(world))

/** A part of a list with its own title. `key` is its day, or what it is: all, due, today, left. */
export interface TaskGroup {
  key: string
  items: readonly Item[]
}

type Compare = (a: Item, b: Item) => number

/** The order in which a day is read: morning, anytime, afternoon, evening. */
function byTime(rows: Tables): Compare {
  const start = ({ start_min }: Item) => (start_min === null ? 0 : lifeMinutes(rows, start_min))
  const part = (item: Item) => GROUPS.indexOf(groupOf(rows, item))
  return (a, b) => part(a) - part(b) || start(a) - start(b) || byPlace(a, b)
}

const groupsOf = (items: readonly Item[], key: (item: Item) => string): TaskGroup[] =>
  [...Map.groupBy(items, key)].map(([name, some]) => ({ key: name, items: some }))

const dayOf = ({ day, due_day }: Item): Day => day ?? due_day!

/** All lists at once, each in the order in which it is read. */
export function taskListsOf(world: World): Record<TaskList, TaskGroup[]> {
  const { rows } = world
  const today = todayOf(world)
  const all: Record<TaskList | 'project', Item[]> = { inbox: [], today: [], ahead: [], done: [], project: [] }
  for (const item of rows.items.values()) {
    const place = placeOf(rows, item, today)
    if (place) all[place].push(item)
  }

  const time = byTime(rows)
  const isPutOff = ({ snoozed_until }: Item) => snoozed_until !== null && snoozed_until > today
  const inbox = all.inbox.toSorted((a, b) => Number(isPutOff(a)) - Number(isPutOff(b)) || byPlace(a, b))

  const isDue = ({ day, due_day }: Item) => day !== today && due_day !== null && due_day <= today
  const isPlanned = ({ day }: Item) => day === today
  const now: TaskGroup[] = [
    { key: 'due', items: all.today.filter(isDue).toSorted((a, b) => byText(a.due_day!, b.due_day!) || byPlace(a, b)) },
    { key: 'today', items: all.today.filter(isPlanned).toSorted(time) },
    { key: 'left', items: all.today.filter((item) => !isDue(item) && !isPlanned(item)).toSorted((a, b) => byText(b.day!, a.day!) || time(a, b)) },
  ]

  const ahead = all.ahead.toSorted(
    (a, b) => byText(dayOf(a), dayOf(b)) || Number(a.day === null) - Number(b.day === null) || time(a, b),
  )
  const done = all.done.toSorted((a, b) => byText(b.day ?? '', a.day ?? '') || byText(b.done_at ?? '', a.done_at ?? '') || byPlace(a, b))
  return {
    inbox: groupsOf(inbox, () => 'all'),
    today: now.filter(({ items }) => items.length > 0),
    ahead: groupsOf(ahead, dayOf),
    done: groupsOf(done, ({ day }) => day ?? 'all'),
  }
}

// ---------------------------------------------------------------------------
// Small steps
// ---------------------------------------------------------------------------
const known = new WeakMap<object, ReadonlyMap<string, readonly Item[]>>()

/** The small steps of every task, by the id of the task. Rows are never changed in place, so once is enough. */
export function smallStepsOf({ items }: Tables): ReadonlyMap<string, readonly Item[]> {
  const before = known.get(items)
  if (before) return before
  const steps = [...items.values()].filter(({ parent_id, deleted_at }) => parent_id !== null && !deleted_at)
  const all = Map.groupBy(steps.toSorted(byPlace), ({ parent_id }) => parent_id!)
  known.set(items, all)
  return all
}

const findSmall = (rows: Tables, id: string): Item | undefined => {
  const step = rows.items.get(id)
  return step?.parent_id && !step.deleted_at ? step : undefined
}

/** A small step has no day and counts nothing by itself. */
export const addSmallStep: Action<{ parent_id: string; title: string }> = (world, { parent_id, title }) => {
  const task = world.rows.items.get(parent_id)
  return task && isThere(task) ? addItem(world, { title, parent_id }) : []
}

export const tickSmallStep: Action<{ id: string; done: boolean }> = (world, { id, done }) => {
  const step = findSmall(world.rows, id)
  if (!step || (step.status === 'done') === done) return []
  return set('items', step, done ? { status: 'done', done_at: world.now.toISOString() } : { status: 'open', done_at: null })
}

/** One place up or down among the steps of its task. */
export const moveSmallStep: Action<{ id: string; by: 1 | -1 }> = (world, { id, by }) => {
  const step = findSmall(world.rows, id)
  if (!step) return []
  const steps = smallStepsOf(world.rows).get(step.parent_id!)!
  const at = steps.indexOf(step)
  if (!steps[at + by]) return []
  const next = steps.toSpliced(at, 1).toSpliced(at + by, 0, step)
  return next.flatMap((one, i) => set('items', one, { sort: i + 1 }))
}

// ---------------------------------------------------------------------------
// Onto a day, and done
// ---------------------------------------------------------------------------
const findOpen = (rows: Tables, id: string): Item | undefined => {
  const item = rows.items.get(id)
  return item && isThere(item) && item.status === 'open' ? item : undefined
}

/** Plans a task for today or a day to come. What is left over leaves a note on its old day, so that day keeps its score. */
export const planTask: Action<{ id: string; day: Day }> = (world, { id, day }) => {
  const item = findOpen(world.rows, id)
  const today = todayOf(world)
  if (!item || item.day === day || day < today) return []
  return item.day && item.day < today ? placeLeftovers(world, [{ id, day: item.day, to: { day } }]) : changeItem(world, { id, day })
}

/** What is ticked on the page "Tasks" was done today, whatever day it was planned for. So it leaves its old time behind. */
export const finishTask: Action<{ id: string }> = (world, { id }) => {
  const item = findOpen(world.rows, id)
  if (!item) return []
  const today = todayOf(world)
  const changes: Change[] = []
  const then = (act: (now: World) => Change[]) => changes.push(...act({ ...world, rows: apply(world.rows, changes) }))
  if (item.day !== null && item.day !== today) {
    then((now) => planTask(now, { id, day: today }))
    then((now) => changeItem(now, { id, timing: 'anytime' }))
  }
  then((now) => finishItem(now, { id }))
  return changes
}

// ---------------------------------------------------------------------------
// Typing into a list
// ---------------------------------------------------------------------------
export interface TypedTask {
  text: string
  /** The list that is open. Its day counts when none was typed. */
  list: TaskList
  /** Then it is a step of this project. */
  project_id?: string | null
}

const DUE = /\b(?:due(?: on| by)?|by) /gi

/** Takes "by Friday" or "due 12 March" out of the text. "By 6 pm" is a time, and "stand by me" is nothing. */
function readDue(text: string, today: Day): { rest: string; due_day: Day | null } {
  for (const found of text.matchAll(DUE)) {
    const behind = text.slice(found.index + found[0].length)
    const typed: Typed = { text: behind }
    const [due_day, ...others] = readDays(typed, today).days
    // The day has to come right after it.
    if (due_day && others.length === 0 && tidyText(behind).endsWith(typed.text)) {
      return { rest: tidyText(`${text.slice(0, found.index)} ${typed.text}`), due_day }
    }
  }
  return { rest: text, due_day: null }
}

/** Was a day or a time typed? */
function saysWhen(world: World, text: string): boolean {
  const typed: Typed = { text }
  const { days, part } = readDays(typed, todayOf(world))
  const { start, window } = readTime(typed, part, profileOf(world.rows)?.clock_24h === false)
  return days.length > 0 || start !== null || window !== null
}

/** What the text means, with the words to show before it is added. Null when it is only a title. */
export function understandTask(world: World, { text, list, project_id = null }: TypedTask): { words: string | null; changes: Change[] } {
  const today = todayOf(world)
  const { rest, due_day } = readDue(tidyText(text), today)
  if (!rest) return { words: null, changes: [] }
  const listDay = { inbox: null, today, ahead: addDays(today, 1), done: null }[project_id ? 'inbox' : list]

  // The text box knows days, times and lengths. But here it is always one new task, never a tick or a glass of water.
  const { lines, changes } = understand(world, { text: rest, day: listDay ?? today })
  const rows = changes.flatMap((change) => (change.op === 'add' && change.table === 'items' ? change.row : []))
  const isTask = rows.length > 0 && rows.length === changes.length && partsOf(rest).length === 1
  // After "by Friday" a time belongs to that, and not to a plan.
  const isPlanned = isTask && saysWhen(world, rest) && !(due_day && readDays({ text: rest }, today).days.length === 0)

  const area = project_id ? world.rows.projects.get(project_id)?.area_id : null
  const more = { due_day, project_id, ...(area && { area_id: area }) }
  const due = dueWords(world, { due_day })?.words
  if (isPlanned) {
    return {
      words: [lines.join(' and '), due].filter(Boolean).join(', '),
      changes: rows.flatMap((row) => addItem(world, { ...row, ...more, repeat: null })),
    }
  }
  const [row] = rows
  const hasLength = isTask && !saysWhen(world, rest) && row!.title.toLowerCase() !== rest.toLowerCase()
  const isShort = hasLength || due_day !== null
  const title = hasLength ? row!.title : isShort ? rest.charAt(0).toUpperCase() + rest.slice(1) : rest
  const length_min = hasLength ? row!.length_min : usualOf(world.rows, title).length_min
  return {
    words: isShort ? [title, hasLength && lengthWords(length_min!), due].filter(Boolean).join(', ') : null,
    // With a due day it is something that comes, also without a plan.
    changes: addItem(world, { ...usualOf(world.rows, title), title, length_min, day: list === 'ahead' && due_day ? null : listDay, ...more }),
  }
}

export const addToList: Action<TypedTask> = (world, typed) => understandTask(world, typed).changes
