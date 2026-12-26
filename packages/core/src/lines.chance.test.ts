import { expect, test } from 'vitest'
import { addItem, changeItem, finishItem, removeItem, reopenItem } from './actions.ts'
import { undo, type Change, type World } from './changes.ts'
import { addHabit, removeHabit, tickHabit, tickLine } from './habit-actions.ts'
import { habitDay, habitsOf } from './habits.ts'
import { usualOf } from './known.ts'
import { linesOf } from './lines.ts'
import { ringsOf } from './rings.ts'
import { after, dice, startedWorld } from './testing.ts'
import { addDays, weekdayOf, type Day, type Weekday } from './time.ts'

// Lines and habits with the same names, mixed by chance. Beside them runs a slow and simple way that knows nothing of
// logs: a habit is done when it has a tick of its own, or when one of its lines is done.

interface Kept {
  name: string
  at: number | null
  weekdays: Weekday[] | null
  isPill: boolean
  start: Day
  end: Day | null
}
interface Thing {
  title: string
  day: Day | null
  start: number | null
  done: boolean
  habit: string | null
  /** The last one with a name says how the next one will be. */
  made: number
}
interface Book {
  habits: Record<string, Kept>
  /** In the order in which they came to their day. */
  things: [id: string, Thing][]
  ticks: string[]
}

const NAMES = ['Gym', 'Read', 'Vitamin D', 'Omega-3', 'Stretch']
const NOON = 12 * 60
const copyOf = (book: Book) => JSON.parse(JSON.stringify(book)) as Book

const lives = ({ start, end }: Kept, day: Day) => start <= day && !(end && end <= day)
const isSame = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()
const thingsOn = (book: Book, day: Day, habit?: string) =>
  book.things
    .map(([, thing]) => thing)
    .filter((thing) => thing.day === day && (habit === undefined || thing.habit === habit))
    // What has no time stands between the morning and the afternoon.
    .toSorted((a, b) => (a.start ?? NOON) - (b.start ?? NOON))
const isDone = (book: Book, id: string, day: Day) =>
  book.ticks.includes(`${id} ${day}`) || thingsOn(book, day, id).some(({ done }) => done)

function linesInBook(book: Book, day: Day): string[] {
  const lines = thingsOn(book, day).map(({ title, start, done }) => ({ title, start, done }))
  const pills = new Map<number, typeof lines>()
  for (const [id, habit] of Object.entries(book.habits)) {
    const isDue = habit.weekdays === null || habit.weekdays.includes(weekdayOf(day))
    if (habit.at === null || !isDue || !lives(habit, day) || thingsOn(book, day, id).length > 0) continue
    const line = { title: habit.name, start: habit.at, done: isDone(book, id, day) }
    if (habit.isPill) pills.set(habit.at, [...(pills.get(habit.at) ?? []), line])
    else lines.push(line)
  }
  for (const [start, all] of pills) lines.push({ title: all.map(({ title }) => title).join(', '), start, done: all.every(({ done }) => done) })
  return lines.map(({ title, start, done }) => `${start ?? 'any'} ${title} ${done ? 'done' : 'open'}`).toSorted()
}

function tickInBook(book: Book, id: string, day: Day, today: Day, done: boolean) {
  if (day > today || !lives(book.habits[id]!, day) || isDone(book, id, day) === done) return
  const its = thingsOn(book, day, id)
  if (!done) for (const thing of its) thing.done = false
  book.ticks = book.ticks.filter((tick) => tick !== `${id} ${day}`)
  const first = its.find((thing) => !thing.done)
  if (done && first) first.done = true
  else if (done) book.ticks.push(`${id} ${day}`)
}

function compare(world: World, book: Book, today: Day) {
  const { rows } = world
  for (const day of [-4, -3, -2, -1, 0, 1, 2].map((far) => addDays(today, far))) {
    const there = Object.keys(book.habits).filter((id) => lives(book.habits[id]!, day))
    const found = habitsOf(rows, day).map((habit) => [habit.id, habitDay(rows, habit, day).done])
    expect([day, found]).toEqual([day, there.map((id) => [id, isDone(book, id, day)])])

    const lines = linesInBook(book, day)
    expect([day, linesOf(rows, day).map((line) => `${line.start_min ?? 'any'} ${line.title} ${line.status}`).toSorted()]).toEqual([day, lines])
    const plan = ringsOf(rows, day).find(({ key }) => key === 'plan')
    expect([plan?.have ?? 0, plan?.of ?? 0]).toEqual([lines.filter((line) => line.endsWith('done')).length, lines.length])
  }
}

test.each(Array.from({ length: 12 }, (_, i) => i + 1))('lines, habits and the ring say the same as a slow and simple way (%i)', (start) => {
  const roll = dice(start)
  const pick = <Kind>(from: readonly Kind[]): Kind => from[roll(from.length)]!
  let today = '2027-03-10'
  let world = startedWorld()
  let book: Book = { habits: {}, things: [], ticks: [] }
  const steps: { changes: Change[]; before: Book }[] = []

  const goBack = () => {
    const step = steps.pop()
    if (!step) return
    world = after(world, undo(world, step.changes))
    book = step.before
  }

  const newThing = (i: number): Change[] => {
    const title = pick([...NAMES, 'vitamin d', 'Call mum'])
    const day = roll(5) === 0 ? null : addDays(today, 1 - roll(4))
    const start_min = day === null ? null : 6 * 60 + 5 + i * 10
    const last = book.things.filter(([, thing]) => isSame(thing.title, title)).toSorted(([, a], [, b]) => a.made - b.made).at(-1)?.[1]
    const named = Object.keys(book.habits).find((id) => !book.habits[id]!.end && isSame(book.habits[id]!.name, title))
    const habit = last?.habit && book.habits[last.habit]?.end === null ? last.habit : (named ?? null)
    const changes = addItem(world, { title, day, ...usualOf(world.rows, title), start_min })
    const [made] = changes
    if (made?.op !== 'add') throw new Error('Nothing was added')
    book.things.push([made.row.id, { title, day, start: start_min, done: false, habit, made: i }])
    return changes
  }

  const newHabit = (): Change[] => {
    const name = pick(NAMES)
    if (Object.values(book.habits).some((habit) => habit.name === name && !habit.end)) return []
    const at = pick([null, 450, 450, 1290])
    const weekdays = pick<Weekday[] | null>([null, null, [1, 3, 5]])
    const [isPill, day] = [roll(2) === 0, addDays(today, 1 - roll(4))]
    const changes = addHabit(world, { name, day, at_min: at, weekdays, card: isPill ? 'supplements' : null })
    const made = changes.find((change) => change.op === 'add' && change.table === 'habits')
    if (made?.op !== 'add') throw new Error('No habit was added')
    const { id } = made.row
    for (const [, thing] of book.things) {
      const old = thing.habit === null ? undefined : book.habits[thing.habit]
      if (isSame(thing.title, name) && (thing.day === null || thing.day >= day) && (!old || old.end)) thing.habit = id
    }
    book.habits[id] = { name, at, weekdays, isPill, start: day, end: null }
    return changes
  }

  const withThing = (what: number): Change[] => {
    if (book.things.length === 0) return []
    const place = roll(book.things.length)
    const [id, thing] = book.things[place]!
    /** It comes to a day after everything that is there already. */
    const goTo = (day: Day) => {
      if (day !== thing.day) book.things.push(...book.things.splice(place, 1))
      thing.day = day
    }
    if (what < 3) {
      goTo(thing.day ?? today)
      thing.done = true
      return finishItem(world, { id })
    }
    if (what === 3) {
      thing.done = false
      return reopenItem(world, { id })
    }
    if (what === 4) {
      goTo(addDays(today, 1 - roll(4)))
      return changeItem(world, { id, day: thing.day })
    }
    if (what === 5) {
      thing.habit = pick([null, ...Object.keys(book.habits)])
      return changeItem(world, { id, habit_id: thing.habit })
    }
    book.things.splice(place, 1)
    return removeItem(world, { id })
  }

  const withHabit = (): Change[] => {
    const ids = Object.keys(book.habits)
    if (ids.length === 0) return []
    const [id, day, done] = [pick(ids), addDays(today, 1 - roll(4)), roll(3) > 0]
    if (roll(8) > 0) {
      tickInBook(book, id, day, today, done)
      return tickHabit(world, { id, day, done })
    }
    const habit = book.habits[id]!
    if (habit.start >= day) delete book.habits[id]
    else if (!habit.end || habit.end > day) habit.end = day
    return removeHabit(world, { id, day })
  }

  /** A click on any line of the day, the way the list does it. */
  const clickLine = (): Change[] => {
    const day = addDays(today, -roll(3))
    const lines = linesOf(world.rows, day)
    if (lines.length === 0) return []
    const line = pick(lines)
    const done = line.status === 'open'
    const thing = book.things.find(([id]) => id === line.id)?.[1]
    if (thing) thing.done = done
    else for (const { id } of line.habits) tickInBook(book, id, day, today, done)
    return tickLine(world, { line, day, done })
  }

  for (let i = 0; i < 80; i++) {
    if (roll(12) === 0) today = addDays(today, 1)
    world = { ...world, now: new Date(Date.parse(`${today}T09:00:00.000Z`) + i * 1000) }
    if (roll(9) === 0) goBack()
    else {
      const before = copyOf(book)
      const things = () => withThing(roll(7))
      const make = pick([newThing, newThing, newThing, newHabit, things, things, things, withHabit, withHabit, clickLine])
      const changes = make(i)
      world = after(world, changes)
      steps.push({ changes, before })
    }
    compare(world, book, today)
  }
  while (steps.length > 0) goBack()
  compare(world, book, today)
  expect(book).toEqual({ habits: {}, things: [], ticks: [] })
})
