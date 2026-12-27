import { describe, expect, test } from 'vitest'
import { addItem, changeItem, finishItem, pinItem, removeItem, reopenItem, type RepeatingFields } from './actions.ts'
import { undo, type Change, type World } from './changes.ts'
import { bigThingsOf, leftoversOf, placeLeftovers, setBigThings } from './checkins.ts'
import { addHabit } from './habit-actions.ts'
import { usualOf } from './known.ts'
import { itemsOn, linesOf } from './lines.ts'
import { amountOn } from './logged.ts'
import { moveItem } from './move.ts'
import { addProject, projectsOf, removeProject } from './projects.ts'
import { changeFromHere, removeFromHere } from './repeat-actions.ts'
import { nextOpenOf, seriesIn, type Repeat } from './repeat.ts'
import { dayScoreOf, sealDays } from './sealing.ts'
import { after, startedWorld } from './testing.ts'
import { addDays, type Day } from './time.ts'
import { understand } from './typing.ts'

// Wednesday, 10 March 2027, 09:00.
const TODAY = '2027-03-10'
const on = (ago: number) => addDays(TODAY, ago)
const h = (hours: number, minutes = 0) => hours * 60 + minutes
const every = (rule: Partial<Repeat> & Pick<Repeat, 'every'>): Repeat => ({ step: 1, until: null, ...rule })
const DAILY = every({ every: 'day' })
const GYM_DAYS = every({ every: 'week', weekdays: [1, 3, 5] })

const plan = (world: World, title: string, fields: RepeatingFields = {}) =>
  after(world, addItem(world, { title, day: TODAY, ...usualOf(world.rows, title), ...fields }))
const gym = (fields: RepeatingFields = {}) => plan(startedWorld(), 'Gym', { start_min: h(7), repeat: GYM_DAYS, ...fields })

const its = (world: World, day: Day, title = 'Gym') => itemsOn(world.rows, day).filter((item) => item.title === title)
const it = (world: World, day: Day, title = 'Gym') => its(world, day, title)[0]!
/** "7:00 Gym open" for every day of these. */
const shown = (world: World, from: Day, count: number) =>
  Array.from({ length: count }, (_, i) => addDays(from, i)).flatMap((day) =>
    itemsOn(world.rows, day).map(({ title, start_min, status }) => `${day.slice(5)} ${start_min === null ? 'any' : start_min / 60} ${title} ${status}`),
  )
const act = (world: World, make: (world: World) => Change[]) => after(world, make(world))
const tick = (world: World, day: Day) => act(world, (now) => finishItem(now, { id: it(now, day).id }))

describe('something that repeats', () => {
  test('stands on each of its days, and its row with the rule on none', () => {
    const world = gym()
    expect(shown(world, TODAY, 7)).toEqual(['03-10 7 Gym open', '03-12 7 Gym open', '03-15 7 Gym open'])
    expect(it(world, TODAY).id).not.toBe(seriesIn(world.rows)[0]!.id)
    expect(it(world, TODAY)).toMatchObject({ day: TODAY, repeat: null, length_min: 60 })
  })

  test('begins on the first day that fits', () => {
    expect(shown(gym({ day: on(1) }), TODAY, 3)).toEqual(['03-12 7 Gym open'])
  })

  test('is not added when it would end before it begins', () => {
    expect(gym({ repeat: { ...GYM_DAYS, until: on(-1) } }).rows.items.size).toBe(0)
  })

  test('keeps its place and its id when it is ticked', () => {
    const start = plan(gym(), 'Shower', { start_min: h(7) })
    const before = linesOf(start.rows, TODAY).map(({ id }) => id)
    expect(linesOf(tick(start, TODAY).rows, TODAY).map(({ id }) => id)).toEqual(before)
  })
})

describe('one day of it', () => {
  test('is ticked alone, and counts what it counts', () => {
    const world = tick(gym(), TODAY)
    expect(shown(world, TODAY, 6)).toEqual(['03-10 7 Gym done', '03-12 7 Gym open', '03-15 7 Gym open'])
    expect(amountOn(world.rows, 'workout_min', TODAY)).toBe(60)
    expect(amountOn(world.rows, 'workout_min', on(2))).toBeNull()
    const open = act(world, (now) => reopenItem(now, { id: it(now, TODAY).id }))
    expect(amountOn(open.rows, 'workout_min', TODAY)).toBeNull()
  })

  test('is moved alone', () => {
    const world = act(gym(), (now) => changeItem(now, { id: it(now, on(2)).id, day: on(3), start_min: h(10) }))
    expect(shown(world, TODAY, 6)).toEqual(['03-10 7 Gym open', '03-13 10 Gym open', '03-15 7 Gym open'])
  })

  test('can be moved onto another day that has it too', () => {
    const world = act(gym(), (now) => moveItem(now, { id: it(now, TODAY).id, to: { day: on(2) } }))
    expect(its(world, TODAY)).toHaveLength(0)
    expect(its(world, on(2))).toHaveLength(2)
  })

  test('is taken out alone, also when it was ticked before', () => {
    const world = act(gym(), (now) => removeItem(now, { id: it(now, on(2)).id }))
    expect(shown(world, TODAY, 6)).toEqual(['03-10 7 Gym open', '03-15 7 Gym open'])
    const ticked = act(tick(gym(), TODAY), (now) => removeItem(now, { id: it(now, TODAY).id }))
    expect(shown(ticked, TODAY, 3)).toEqual(['03-12 7 Gym open'])
    expect(amountOn(ticked.rows, 'workout_min', TODAY)).toBeNull()
  })

  test('goes back with Undo, and can be ticked again after that', () => {
    const start = gym()
    for (const make of [
      (now: World) => finishItem(now, { id: it(now, TODAY).id }),
      (now: World) => changeItem(now, { id: it(now, TODAY).id, day: on(1) }),
      (now: World) => removeItem(now, { id: it(now, TODAY).id }),
    ]) {
      const changes = make(start)
      const back = act(after(start, changes), (now) => undo(now, changes))
      expect(shown(back, TODAY, 7)).toEqual(shown(start, TODAY, 7))
      const again = tick(back, TODAY)
      expect(shown(again, TODAY, 1)).toEqual(['03-10 7 Gym done'])
      expect(amountOn(again.rows, 'workout_min', TODAY)).toBe(60)
    }
  })

  test('is the same row when two laptops tick it', () => {
    const start = gym()
    const [one, two] = [start, start].map((world) => finishItem(world, { id: it(world, TODAY).id }))
    const { rows } = after(start, [...one!, ...two!])
    expect(rows.items.size).toBe(start.rows.items.size + 1)
    expect(shown({ ...start, rows }, TODAY, 1)).toEqual(['03-10 7 Gym done'])
    expect(amountOn(rows, 'workout_min', TODAY)).toBe(60)
  })

  test('without any change there is nothing to save', () => {
    const world = gym()
    expect(changeItem(world, { id: it(world, TODAY).id, title: 'Gym', start_min: h(7) })).toEqual([])
    expect(finishItem(world, { id: seriesIn(world.rows)[0]!.id })).toEqual([])
  })

  test('gets a row when something else has to point to it', () => {
    const world = gym()
    const { id } = it(world, TODAY)
    const pinned = after(world, pinItem(world, { id }))
    expect(pinned.rows.items.get(id)).toMatchObject({ title: 'Gym', day: TODAY, repeat: null })
    expect(pinItem(pinned, { id })).toEqual([])
    expect(shown(pinned, TODAY, 7)).toEqual(shown(world, TODAY, 7))
  })
})

const changed = (world: World, day: Day, fields: RepeatingFields) =>
  act(world, (now) => changeFromHere(now, { id: it(now, day).id, ...fields }))

describe('from one day on', () => {
  test('time and name change, and the days before stay', () => {
    const start = gym({ day: on(-7) })
    const world = changed(start, on(2), { start_min: h(18), title: 'Weights' })
    expect(shown(world, on(-7), 13)).toEqual([
      '03-03 7 Gym open',
      '03-05 7 Gym open',
      '03-08 7 Gym open',
      '03-10 7 Gym open',
      '03-12 18 Weights open',
      '03-15 18 Weights open',
    ])
  })

  test('nothing that is over changes, also when an old day is open', () => {
    const start = gym({ day: on(-7) })
    const world = changed(start, on(-5), { start_min: h(18), repeat: DAILY })
    expect(shown(world, on(-7), 9)).toEqual([
      '03-03 7 Gym open',
      '03-05 7 Gym open',
      '03-08 7 Gym open',
      '03-10 18 Gym open',
      '03-11 18 Gym open',
    ])
  })

  test('another rule leaves alone what is done, and takes the open days with it', () => {
    let world = tick(gym(), TODAY)
    world = act(world, (now) => changeItem(now, { id: it(now, on(2)).id, start_min: h(10) }))
    world = changed(world, TODAY, { repeat: every({ every: 'week', weekdays: [2, 4] }) })
    expect(shown(world, TODAY, 7)).toEqual(['03-10 7 Gym done', '03-11 7 Gym open', '03-16 7 Gym open'])
  })

  test('a day that was different stays different, but follows in the rest', () => {
    let world = act(gym(), (now) => changeItem(now, { id: it(now, on(2)).id, start_min: h(10) }))
    world = changed(world, TODAY, { title: 'Weights', start_min: h(8), length_min: 45 })
    expect(shown(world, TODAY, 6)).toEqual(['03-10 8 Weights open', '03-12 10 Weights open', '03-15 8 Weights open'])
    expect(it(world, on(2), 'Weights').length_min).toBe(45)
  })

  test('the day that was meant changes in any case', () => {
    let world = act(gym(), (now) => changeItem(now, { id: it(now, TODAY).id, start_min: h(10) }))
    world = changed(world, TODAY, { start_min: h(12) })
    expect(shown(world, TODAY, 3)).toEqual(['03-10 12 Gym open', '03-12 12 Gym open'])
  })

  test('a change for later stays when something else changes before it', () => {
    let world = changed(gym(), on(5), { start_min: h(18) })
    world = changed(world, TODAY, { title: 'Weights' })
    expect(shown(world, TODAY, 6)).toEqual(['03-10 7 Weights open', '03-12 7 Weights open', '03-15 18 Weights open'])
  })

  test('every second week keeps its rhythm when only its last day changes', () => {
    const rule = every({ every: 'week', step: 2, weekdays: [1] })
    const start = gym({ day: on(-2), repeat: rule })
    const id = nextOpenOf(start.rows, seriesIn(start.rows)[0]!, TODAY)!.id
    const world = after(start, changeFromHere(start, { id, repeat: { ...rule, until: '2027-04-10' } }))
    expect(shown(world, on(-2), 60)).toEqual(['03-08 7 Gym open', '03-22 7 Gym open', '04-05 7 Gym open'])
  })

  test('it ends after this day', () => {
    const start = tick(gym(), on(5))
    const world = changed(start, on(2), { repeat: null })
    expect(shown(world, TODAY, 14)).toEqual(['03-10 7 Gym open', '03-12 7 Gym open', '03-15 7 Gym done'])
  })

  test('it goes away, and what was done stays', () => {
    const start = tick(gym({ day: on(-7) }), on(-2))
    const world = act(start, (now) => removeFromHere(now, { id: it(now, TODAY).id }))
    expect(shown(world, on(-7), 20)).toEqual(['03-03 7 Gym open', '03-05 7 Gym open', '03-08 7 Gym done'])
    const all = act(gym(), (now) => removeFromHere(now, { id: seriesIn(now.rows)[0]!.id }))
    expect(shown(all, TODAY, 20)).toEqual([])
    expect(seriesIn(all.rows)).toEqual([])
  })

  test('an end before a later rule doesn\'t bring back the days of the old one', () => {
    let world = changed(gym(), on(2), { repeat: every({ every: 'month', date: 30 }) })
    world = act(world, (now) => removeFromHere(now, { id: it(now, on(20)).id }))
    expect(shown(world, TODAY, 60)).toEqual(['03-10 7 Gym open'])
  })

  test('an old day goes away too when it was meant', () => {
    const start = gym({ day: on(-7) })
    const world = act(start, (now) => removeFromHere(now, { id: it(now, on(-5)).id }))
    expect(shown(world, on(-7), 20)).toEqual(['03-03 7 Gym open', '03-08 7 Gym open'])
  })

  test('goes back with Undo', () => {
    const start = act(tick(gym({ day: on(-7) }), on(-2)), (now) => changeItem(now, { id: it(now, on(5)).id, day: on(6) }))
    for (const make of [
      (now: World) => changeFromHere(now, { id: it(now, on(2)).id, title: 'Weights', repeat: DAILY }),
      (now: World) => changeFromHere(now, { id: it(now, TODAY).id, repeat: null }),
      (now: World) => removeFromHere(now, { id: it(now, on(-2)).id }),
    ]) {
      const changes = make(start)
      const world = after(start, changes)
      expect(shown(world, on(-7), 20)).not.toEqual(shown(start, on(-7), 20))
      expect(shown(act(world, (now) => undo(now, changes)), on(-7), 20)).toEqual(shown(start, on(-7), 20))
    }
  })
})

describe('something that is there begins to repeat', () => {
  test('and is its own first day', () => {
    const start = tick(plan(startedWorld(), 'Gym', { start_min: h(7) }), TODAY)
    const { id } = it(start, TODAY)
    const world = after(start, changeFromHere(start, { id, repeat: DAILY }))
    expect(shown(world, TODAY, 3)).toEqual(['03-10 7 Gym done', '03-11 7 Gym open', '03-12 7 Gym open'])
    expect(it(world, TODAY).id).toBe(id)
  })

  test('a quick task gets a day', () => {
    const start = plan(startedWorld(), 'Water the plants', { day: null })
    const [item] = start.rows.items.values()
    const world = after(start, changeFromHere(start, { id: item!.id, repeat: every({ every: 'week', weekdays: [3] }) }))
    expect(shown(world, TODAY, 9)).toEqual(['03-10 any Water the plants open', '03-17 any Water the plants open'])
  })

  test('days that are over stay without it, but its rhythm goes back to its own day', () => {
    const start = plan(startedWorld(), 'Gym', { day: on(-5) })
    const world = act(start, (now) => changeFromHere(now, { id: it(now, on(-5)).id, repeat: every({ every: 'day', step: 2 }) }))
    expect(shown(world, on(-5), 9)).toEqual(['03-05 any Gym open', '03-11 any Gym open', '03-13 any Gym open'])
  })

  test('again after Undo', () => {
    const start = plan(startedWorld(), 'Gym')
    const changes = changeFromHere(start, { id: it(start, TODAY).id, repeat: DAILY })
    const back = act(after(start, changes), (now) => undo(now, changes))
    expect(shown(back, TODAY, 3)).toEqual(['03-10 any Gym open'])
    const again = act(back, (now) => changeFromHere(now, { id: it(now, TODAY).id, title: 'Weights', repeat: DAILY }))
    expect(shown(again, TODAY, 2)).toEqual(['03-10 any Weights open', '03-11 any Weights open'])
  })
})

describe('the clock changes', () => {
  // Summer time begins on 28 March and ends on 31 October 2027 in Europe, and on 14 March and 7 November in New York.
  test.each([
    ['Europe/Berlin', '2027-03-27', ['06:00', '05:00', '05:00']],
    ['Europe/Berlin', '2027-10-30', ['05:00', '06:00', '06:00']],
    ['America/New_York', '2027-03-13', ['12:00', '11:00', '11:00']],
    ['America/New_York', '2027-11-06', ['11:00', '12:00', '12:00']],
  ])('and seven o\'clock stays seven o\'clock (%s, %s)', (timezone, first, moments) => {
    let world = startedWorld({ now: `${addDays(first, 5)}T15:00:00.000Z`, timezone })
    world = plan(world, 'Gym', { day: first, start_min: h(7), repeat: DAILY })
    const days = [0, 1, 2].map((far) => addDays(first, far))
    for (const day of days) world = tick(world, day)
    expect(days.map((day) => it(world, day).start_min)).toEqual([h(7), h(7), h(7)])
    expect(days.map((day) => it(world, day).done_at)).toEqual(days.map((day, i) => `${day}T${moments[i]}:00.000Z`))
    expect(itemsOn(world.rows, addDays(first, 3))).toHaveLength(1)
  })

  test('and a time in the night that is skipped or comes twice still belongs to its day', () => {
    for (const first of ['2027-03-27', '2027-10-30']) {
      let world = startedWorld({ now: `${addDays(first, 5)}T15:00:00.000Z`, timezone: 'Europe/Berlin' })
      world = plan(world, 'Late film', { day: first, start_min: h(2, 30), repeat: DAILY })
      world = act(world, (now) => finishItem(now, { id: it(now, first, 'Late film').id }))
      expect(shown(world, first, 2).map((line) => line.slice(-4))).toEqual(['done', 'open'])
      expect(it(world, first, 'Late film').done_at?.slice(0, 10)).toBe(addDays(first, 1))
    }
  })
})

describe('everything around it', () => {
  test('a big thing can be one day of it, and stays the same one', () => {
    const start = gym()
    const { id } = it(start, TODAY)
    const world = after(start, setBigThings(start, { day: TODAY, ids: [id] }))
    expect(bigThingsOf(world.rows, TODAY).map((item) => item.id)).toEqual([id])
    expect(world.rows.items.has(id)).toBe(true)
    expect(shown(world, TODAY, 3)).toEqual(shown(start, TODAY, 3))
  })

  test('what was left over is only asked for when it does not come again today', () => {
    const daily = gym({ day: on(-1), repeat: DAILY })
    expect(leftoversOf(daily, { which: 'morning', day: TODAY })).toEqual([])
    const weekly = gym({ day: on(-1), repeat: every({ every: 'week', weekdays: [2] }) })
    const [left] = leftoversOf(weekly, { which: 'morning', day: TODAY })
    const moved = after(weekly, placeLeftovers(weekly, [{ id: left!.id, day: on(-1), to: { day: TODAY } }]))
    expect(shown(moved, on(-1), 8)).toEqual(['03-10 any Gym open', '03-16 7 Gym open'])
    // The day it comes from keeps its score.
    expect(dayScoreOf(moved, on(-1))).toBe(dayScoreOf(weekly, on(-1)))
    const dropped = after(moved, placeLeftovers(moved, [{ id: left!.id, day: on(-1), to: 'drop' }]))
    expect(shown(dropped, on(-1), 8)).toEqual(['03-16 7 Gym open'])
  })

  test('sealed days stay sealed when the rule changes', () => {
    let world = tick(gym({ day: on(-7) }), on(-2))
    world = act(world, sealDays)
    expect(sealDays(world)).toEqual([])
    world = act(world, (now) => changeFromHere(now, { id: it(now, TODAY).id, title: 'Weights', start_min: h(9), repeat: DAILY }))
    expect(sealDays(world)).toEqual([])
    expect(sealDays(act(world, (now) => removeFromHere(now, { id: seriesIn(now.rows)[0]!.id })))).toEqual([])
  })

  test('typing means only this day', () => {
    const start = gym()
    const world = after(start, understand(start, { text: 'move gym to 6 pm', day: TODAY }).changes)
    expect(shown(world, TODAY, 3)).toEqual(['03-10 18 Gym open', '03-12 7 Gym open'])
    const done = after(start, understand(start, { text: 'gym done', day: TODAY }).changes)
    expect(shown(done, TODAY, 3)).toEqual(['03-10 7 Gym done', '03-12 7 Gym open'])
  })

  test('the usual length comes from the rule, not from one different day', () => {
    const world = act(gym(), (now) => changeItem(now, { id: it(now, TODAY).id, length_min: 20 }))
    expect(usualOf(world.rows, 'gym').length_min).toBe(60)
  })

  test('a new habit with its name takes it along from today on', () => {
    const start = plan(startedWorld(), 'Stretch', { day: on(-3), repeat: DAILY })
    const world = after(start, addHabit(start, { name: 'Stretch' }))
    const [habit] = world.rows.habits.values()
    expect(it(world, TODAY, 'Stretch').habit_id).toBe(habit!.id)
    expect(it(world, on(-1), 'Stretch').habit_id).toBeNull()
  })

  test('in a project it is no step, and goes away with it', () => {
    const start = after(startedWorld(), addProject(startedWorld(), { name: 'Balcony' }))
    const [project] = start.rows.projects.values()
    const world = tick(plan(start, 'Gym', { project_id: project!.id, repeat: DAILY }), TODAY)
    expect(projectsOf(world.rows)[0]!.steps).toEqual([])
    expect(shown(act(world, (now) => removeProject(now, { id: project!.id })), TODAY, 3)).toEqual(['03-10 any Gym done'])
  })

  test('the next open one is found, also when it was moved', () => {
    let world = tick(gym(), TODAY)
    const next = () => nextOpenOf(world.rows, seriesIn(world.rows)[0]!, TODAY)?.day
    expect(next()).toBe(on(2))
    world = act(world, (now) => changeItem(now, { id: it(now, on(2)).id, day: on(1) }))
    expect(next()).toBe(on(1))
    world = act(world, (now) => removeItem(now, { id: it(now, on(1)).id }))
    expect(next()).toBe(on(5))
  })
})
