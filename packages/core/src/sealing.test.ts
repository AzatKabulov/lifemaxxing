import { describe, expect, test } from 'vitest'
import { addItem, changeItem, changeProfile, finishItem, logMetric, removeItem, removeLog, reopenItem, type NewLog, type RepeatingFields } from './actions.ts'
import { changeSettings } from './cards.ts'
import { add, set, undo, type Change, type World } from './changes.ts'
import { changeDay, dayRowOf } from './days.ts'
import { saveFeeling } from './feelings.ts'
import { setGoal } from './goals.ts'
import { addHabit, changeHabit, removeHabit, tickHabit } from './habit-actions.ts'
import { itemsOn } from './lines.ts'
import { changeFromHere } from './repeat-actions.ts'
import { ringsOf, scoreOf } from './rings.ts'
import type { Item } from './rows.ts'
import { dayRingsOf, dayScoreOf, daysToSeal, factsOf, movedOnFrom, sealDay, sealDays } from './sealing.ts'
import { findMetric } from './start.ts'
import { after, startedWorld } from './testing.ts'
import { addDays, type Day } from './time.ts'

// It is Wednesday, 10 March 2027, 09:00.
const TODAY = '2027-03-10'
const YESTERDAY = '2027-03-09'
const TOMORROW = '2027-03-11'
const h = (hours: number, minutes = 0) => hours * 60 + minutes

const log = (world: World, ...logs: NewLog[]) => logs.reduce((now, one) => after(now, logMetric(now, one)), world)
const plan = (world: World, title: string, fields: RepeatingFields = {}) => after(world, addItem(world, { title, day: YESTERDAY, ...fields }))
const find = (world: World, title: string): Item => [...world.rows.items.values()].find((item) => item.title === title)!
const finish = (world: World, title: string) => after(world, finishItem(world, { id: find(world, title).id }))
const seal = (world: World, day: Day = YESTERDAY) => after(world, sealDay(world, { day }))
const rowOf = (world: World, day: Day = YESTERDAY) => dayRowOf(world.rows, day)

/** Yesterday, with 1 of 2 lines done and 3 of 6 glasses. */
const usual = () => log(finish(plan(plan(startedWorld(), 'Gym', { start_min: h(14) }), 'Read'), 'Gym'), { metric: 'water_ml', value: 750, day: YESTERDAY })

const habit = (world: World, name: string) => [...world.rows.habits.values()].find((one) => one.name === name)!.id

/** Yesterday with two habits, one of them ticked. */
const withHabits = () => {
  const start = usual()
  const one = after(start, addHabit(start, { name: 'Stretch', day: YESTERDAY }))
  const two = after(one, addHabit(one, { name: 'Tea', day: YESTERDAY }))
  return after(two, tickHabit(two, { id: habit(two, 'Stretch'), day: YESTERDAY, done: true }))
}

/** The same seal, but with the score that other rules gave it back then. */
const withScore = (world: World, score: number, day: Day = YESTERDAY) => {
  const row = rowOf(world, day)!
  const stamp = String(row.facts!.stamp).replace(/-.*/, `-${score}`)
  return after(world, set('days', row, { score, facts: { ...row.facts, stamp } }))
}

/** What a check-in writes when it moves a line on. */
const leave = (world: World, title: string, day: Day | null) => {
  const { id } = find(world, title)
  const note = add(world, 'item_days', { item_id: id, day: YESTERDAY, status: 'skipped', moved_to: day })
  return after(world, [...changeItem(world, { id, day }), note])
}

/** Today, closed at half past nine, and the same planner the next morning. */
const evening = () => seal({ ...log(startedWorld(), { metric: 'water_ml', value: 750 }), now: new Date('2027-03-10T21:30:00Z') }, TODAY)
const morning = (world: World) => ({ ...world, now: new Date('2027-03-11T08:00:00Z') })

const water = (world: World) => [...world.rows.logs.values()].find(({ value }) => value === 750)!
const goal = (world: World, from_day: Day) =>
  add(world, 'metric_targets', { metric_id: findMetric(world.rows, 'water_ml')!.id, from_day, value: 3000 })
const afterNight = (meta: NonNullable<NewLog['meta']>) =>
  factsOf(log(startedWorld(), { metric: 'sleep_min', value: 420, meta }).rows, TODAY)

describe('the facts of a day', () => {
  test('are not there when nothing is known, also when something was planned', () => {
    expect(factsOf(startedWorld().rows, YESTERDAY)).toBeNull()
    expect(factsOf(plan(startedWorld(), 'Gym').rows, YESTERDAY)).toBeNull()
  })

  test('hold what was logged and leave out what was not, because unknown is not zero', () => {
    const { rows } = log(
      startedWorld(),
      { metric: 'water_ml', value: 250, day: YESTERDAY },
      { metric: 'water_ml', value: 500, day: YESTERDAY },
      { metric: 'steps', value: 0, day: YESTERDAY },
      { metric: 'pages', value: 4 },
    )
    expect(factsOf(rows, YESTERDAY)?.logged).toEqual({ water_ml: 750, steps: 0 })
    expect(factsOf(rows, TODAY)?.logged).toEqual({ pages: 4 })
  })

  test('keep the mood of the morning and of the evening apart', () => {
    const start = usual()
    expect(factsOf(start.rows, YESTERDAY)?.felt).toEqual({})
    const morning = after(start, saveFeeling(start, { metric: 'mood', which: 'morning', day: YESTERDAY, value: 2 }))
    const tired = after(morning, saveFeeling(morning, { metric: 'energy', which: 'morning', day: YESTERDAY, value: 1 }))
    expect(factsOf(tired.rows, YESTERDAY)?.felt).toEqual({ morning_mood: 2, morning_energy: 1 })
    const { rows } = after(tired, saveFeeling(tired, { metric: 'mood', which: 'evening', day: YESTERDAY, value: 5 }))
    expect(factsOf(rows, YESTERDAY)?.felt).toEqual({ morning_mood: 2, morning_energy: 1, evening_mood: 5 })
    expect(factsOf(rows, YESTERDAY)?.logged).toEqual({ water_ml: 750 })
  })

  test('know when the night began and ended, and midnight is no jump', () => {
    expect(afterNight({ from: h(23, 30), to: h(7) })?.night).toEqual({ from: -30, to: h(7) })
    expect(afterNight({ from: h(0, 30), to: h(7) })?.night).toEqual({ from: 30, to: h(7) })
    expect(afterNight({ from: h(4), to: h(11) })?.night).toEqual({ from: h(4), to: h(11) })
  })

  test('never make up the times of a night', () => {
    for (const meta of [{}, { to: h(7) }, { from: h(23) }]) expect(afterNight(meta)).not.toHaveProperty('night')
  })

  test('count the things to do, and when the first one that was done was planned', () => {
    let world = plan(startedWorld(), 'Late film', { start_min: h(0, 30) })
    for (const [title, start_min] of [['Gym', h(14)], ['Call', h(11)], ['Early run', h(6)], ['Read', null]] as const) {
      world = plan(world, title, { start_min })
    }
    world = finish(finish(finish(world, 'Late film'), 'Gym'), 'Call')
    expect(factsOf(world.rows, YESTERDAY)?.tasks).toEqual({ done: 3, all: 5, first: h(11) })
    const film = finish(plan(startedWorld(), 'Late film', { start_min: h(0, 30) }), 'Late film')
    expect(factsOf(film.rows, YESTERDAY)?.tasks).toEqual({ done: 1, all: 1, first: h(24, 30) })
    const read = finish(plan(startedWorld(), 'Read'), 'Read')
    expect(factsOf(read.rows, YESTERDAY)?.tasks).toEqual({ done: 1, all: 1 })
  })

  test('leave out small steps and what was removed, but not what was dropped', () => {
    let world = usual()
    world = plan(plan(world, 'Step', { parent_id: find(world, 'Read').id }), 'Removed')
    world = after(world, removeItem(world, { id: find(world, 'Removed').id }))
    world = plan(world, 'Dropped')
    world = after(world, set('items', find(world, 'Dropped'), { status: 'dropped' }))
    expect(factsOf(world.rows, YESTERDAY)?.tasks).toMatchObject({ done: 1, all: 3 })
  })

  test('hold the rings as they were, and nothing the database could not keep', () => {
    const facts = factsOf(usual().rows, YESTERDAY)
    expect(facts).toMatchObject({ v: 1, rings: { plan: { have: 1, of: 2 }, water: { have: 3, of: 6 } } })
    expect(JSON.parse(JSON.stringify(facts))).toStrictEqual(facts)
  })
})

describe('what a check-in has moved on', () => {
  test('still counts for the day it comes from, so moving it is not the same as doing it', () => {
    const before = usual()
    for (const day of [TODAY, null]) {
      const left = leave(before, 'Read', day)
      const { rows } = left
      expect(ringsOf(rows, YESTERDAY)[0]).toMatchObject({ have: 1, of: 1 })
      expect(dayRingsOf(rows, YESTERDAY)).toEqual(dayRingsOf(before.rows, YESTERDAY))
      expect(dayRingsOf(rows, YESTERDAY)[0]).toMatchObject({ have: 1, of: 2 })
      expect(dayScoreOf(left, YESTERDAY)).toBe(50)
      expect(factsOf(rows, YESTERDAY)).toEqual(factsOf(before.rows, YESTERDAY))
    }
  })

  test('counts there as not done, also when it is done on the new day', () => {
    const { rows } = finish(leave(usual(), 'Read', TODAY), 'Read')
    expect(dayRingsOf(rows, YESTERDAY)[0]).toMatchObject({ have: 1, of: 2 })
    expect(dayRingsOf(rows, TODAY)[0]).toMatchObject({ have: 1, of: 1 })
  })

  test('counts there also when it is removed on the new day, or removing it would raise an old score', () => {
    const left = leave(usual(), 'Read', TODAY)
    const { rows } = after(left, removeItem(left, { id: find(left, 'Read').id }))
    expect(dayRingsOf(rows, YESTERDAY)[0]).toMatchObject({ have: 1, of: 2 })
    expect(dayRingsOf(rows, TODAY).map(({ key }) => key)).not.toContain('plan')
  })

  test('what was dropped counts too', () => {
    const start = usual()
    const { rows } = after(start, set('items', find(start, 'Read'), { status: 'dropped' }))
    expect(ringsOf(rows, YESTERDAY)[0]).toMatchObject({ have: 1, of: 1 })
    expect(dayRingsOf(rows, YESTERDAY)[0]).toMatchObject({ have: 1, of: 2 })
  })

  test('can be told in words', () => {
    const start = leave(plan(usual(), 'Call'), 'Read', TODAY)
    const { rows } = after(start, set('items', find(start, 'Call'), { status: 'dropped' }))
    expect(movedOnFrom(rows, YESTERDAY)).toEqual({ moved: 1, dropped: 1 })
    expect(movedOnFrom(rows, TODAY)).toEqual({ moved: 0, dropped: 0 })
  })

  test('counts once when it came back, and not at all when it was removed then', () => {
    const left = leave(usual(), 'Read', TODAY)
    const back = after(left, changeItem(left, { id: find(left, 'Read').id, day: YESTERDAY }))
    expect(dayRingsOf(finish(back, 'Read').rows, YESTERDAY)[0]).toMatchObject({ have: 2, of: 2 })
    const removed = after(back, removeItem(back, { id: find(back, 'Read').id }))
    expect(dayRingsOf(removed.rows, YESTERDAY)[0]).toMatchObject({ have: 1, of: 1 })
  })

  test('stays the same when it repeats from now on', () => {
    const left = leave(usual(), 'Read', TODAY)
    const { rows } = after(left, changeFromHere(left, { id: find(left, 'Read').id, repeat: { every: 'day', step: 1, until: null } }))
    expect(dayRingsOf(rows, YESTERDAY)[0]).toMatchObject({ have: 1, of: 2 })
  })

  test('counts a day of something that repeats, but not when it was taken out', () => {
    const tea = plan(usual(), 'Tea', { repeat: { every: 'day', step: 1, until: null } })
    expect(dayRingsOf(tea.rows, YESTERDAY)[0]).toMatchObject({ have: 1, of: 3 })
    const { id } = itemsOn(tea.rows, YESTERDAY).find(({ title }) => title === 'Tea')!
    expect(dayRingsOf(after(tea, removeItem(tea, { id })).rows, YESTERDAY)[0]).toMatchObject({ have: 1, of: 2 })
  })

  test('is the plain rings when nothing was moved', () => {
    const world = usual()
    expect(dayRingsOf(world.rows, YESTERDAY)).toEqual(ringsOf(world.rows, YESTERDAY))
    expect(dayScoreOf(world, YESTERDAY)).toBe(scoreOf(world.rows, YESTERDAY))
  })
})

describe('sealing a day', () => {
  test('keeps its score and its facts', () => {
    const world = seal(usual())
    expect(rowOf(world)).toMatchObject({
      day: YESTERDAY,
      score: 50,
      facts: factsOf(world.rows, YESTERDAY),
      sealed_at: '2027-03-10T09:00:00.000Z',
    })
  })

  test('leaves what else stands in its row', () => {
    const start = usual()
    const world = seal(after(start, changeDay(start, YESTERDAY, { good_thing: 'Sun' })))
    expect(rowOf(world)).toMatchObject({ good_thing: 'Sun', score: 50 })
  })

  test('does nothing a second time, for a day that is not known, and for one that has not come', () => {
    const world = seal(usual())
    expect(sealDay({ ...world, now: new Date('2027-03-10T12:00:00Z') }, { day: YESTERDAY })).toEqual([])
    expect(sealDay(plan(startedWorld(), 'Gym'), { day: YESTERDAY })).toEqual([])
    const early = log(startedWorld(), { metric: 'water_ml', value: 250, day: TOMORROW })
    expect(sealDay(early, { day: TOMORROW })).toEqual([])
  })

  test('is taken off again when the last thing of the day goes away', () => {
    const world = seal(log(startedWorld(), { metric: 'mood', value: 4, day: YESTERDAY }))
    expect(rowOf(world)?.sealed_at).not.toBeNull()
    const [id] = world.rows.logs.keys()
    const empty = after(world, removeLog(world, { id: id! }))
    expect(daysToSeal(empty)).toEqual([YESTERDAY])
    const open = seal(empty)
    expect(rowOf(open)).toMatchObject({ score: null, facts: null, sealed_at: null })
    expect(daysToSeal(open)).toEqual([])
  })

  test('goes back with Undo', () => {
    const world = usual()
    const step = sealDay(world, { day: YESTERDAY })
    const sealed = after(world, step)
    expect(rowOf(after(sealed, undo(sealed, step)))).toMatchObject({ score: null, facts: null, sealed_at: null })
  })

  test('comes to the same on two devices, whatever order their rows have', () => {
    const world = log(usual(), { metric: 'mood', value: 4, day: YESTERDAY })
    const turned = { ...world.rows, logs: new Map([...world.rows.logs].toReversed()), items: new Map([...world.rows.items].toReversed()) }
    const [one, other] = [seal(world), seal({ ...world, rows: turned })]
    expect(rowOf(other)).toEqual(rowOf(one))
    expect(daysToSeal({ ...one, rows: { ...turned, days: one.rows.days } })).toEqual([])
  })

  test('of two laptops at the same time never keeps the score of one with the facts of the other', () => {
    const start = seal(usual())
    const drunk = log(start, { metric: 'water_ml', value: 750, day: YESTERDAY })
    const one = sealDay(drunk, { day: YESTERDAY })
    // The other one has heard of the water, but not of the seal. Its score is the one from before, so it doesn't change.
    const reopened = after(drunk, reopenItem(drunk, { id: find(drunk, 'Gym').id }))
    const both = after(reopened, [...one, ...sealDay(reopened, { day: YESTERDAY })])
    expect(dayScoreOf(both, YESTERDAY)).toBe(50)
    expect(rowOf(seal(both))).toMatchObject({ score: 50, facts: factsOf(both.rows, YESTERDAY) })
    expect(daysToSeal(seal(both))).toEqual([])
  })

  test('a day without anything to fill has facts and no score', () => {
    const start = startedWorld()
    const goals = [...start.rows.metric_targets.values()].flatMap((goal) => set('metric_targets', goal, { value: 0 }))
    const world = seal(log(after(start, goals), { metric: 'pages', value: 4, day: YESTERDAY }))
    expect(rowOf(world)).toMatchObject({ score: null, facts: { logged: { pages: 4 }, rings: {} } })
    expect(rowOf(world)?.sealed_at).not.toBeNull()
    expect(daysToSeal(world)).toEqual([])
  })
})

describe('which days have to be sealed', () => {
  test('are the ones that are over and known, however long ago', () => {
    const world = log(
      plan(startedWorld(), 'Only planned', { day: '2027-03-08' }),
      { metric: 'water_ml', value: 250, day: '2027-02-20' },
      { metric: 'water_ml', value: 250, day: YESTERDAY },
      { metric: 'water_ml', value: 250, day: TODAY },
      { metric: 'water_ml', value: 250, day: TOMORROW },
    )
    expect(daysToSeal(world)).toEqual(['2027-02-20', YESTERDAY])
  })

  test('a day that was only ticked is known too', () => {
    expect(daysToSeal(finish(plan(startedWorld(), 'Call'), 'Call'))).toEqual([YESTERDAY])
  })

  test('at half past three at night the day before is not over', () => {
    const world = { ...log(startedWorld(), { metric: 'mood', value: 4, day: TODAY }) }
    expect(daysToSeal({ ...world, now: new Date('2027-03-11T03:30:00Z') })).toEqual([])
    expect(daysToSeal({ ...world, now: new Date('2027-03-11T04:00:00Z') })).toEqual([TODAY])
  })

  describe('a day that was closed in the evening', () => {
    test('has its score, but it is only sealed when it is over', () => {
      const world = evening()
      expect(rowOf(world, TODAY)).toMatchObject({ score: 50, facts: { logged: { water_ml: 750 } }, sealed_at: null })
      expect(daysToSeal(world)).toEqual([])
      expect(daysToSeal(morning(world))).toEqual([TODAY])
      const sealed = seal(morning(world), TODAY)
      expect(rowOf(sealed, TODAY)).toMatchObject({ score: 50, sealed_at: '2027-03-11T08:00:00.000Z' })
      expect(daysToSeal(sealed)).toEqual([])
    })

    test('is left alone when a newer version has closed it', () => {
      const world = evening()
      const newer = after(world, set('days', rowOf(world, TODAY)!, { facts: { v: 2 } }))
      expect(sealDay(newer, { day: TODAY })).toEqual([])
    })

    test('counts the glass at 23:50, and the habit that was new that night', () => {
      const late = { ...evening(), now: new Date('2027-03-10T23:50:00Z') }
      expect(rowOf(seal(morning(log(late, { metric: 'water_ml', value: 750 })), TODAY), TODAY)).toMatchObject({ score: 100 })
      const habit = after(late, addHabit(late, { name: 'Stretch' }))
      expect(rowOf(seal(morning(habit), TODAY), TODAY)).toMatchObject({ score: 25 })
    })
  })

  test.each<[string, (world: World) => World]>([
    ['in another part of the world', (world) => ({ ...world, timezone: 'America/Los_Angeles' })],
    ['on the other side of it', (world) => ({ ...world, timezone: 'Pacific/Auckland' })],
    ['when the day starts much later now', (world) => after(world, changeProfile(world, { day_start: h(10) }))],
    ['when a clock is wrong', (world) => ({ ...world, now: new Date('2037-01-01T00:00:00Z') })],
  ])('a sealed one stays as it is %s', (_, move) => {
    const world = move({ ...seal(usual()), now: new Date('2027-03-12T20:00:00Z') })
    expect(daysToSeal(world)).toEqual([])
    expect(dayScoreOf(withScore(world, 77), YESTERDAY)).toBe(77)
  })

  test.each<[string, (world: World) => Change[]]>([
    ['a new log', (world) => logMetric(world, { metric: 'mood', value: 3, day: YESTERDAY })],
    ['another amount', (world) => set('logs', water(world), { value: 500 })],
    ['a log that counts something else', (world) => set('logs', water(world), { metric_id: findMetric(world.rows, 'pages')!.id })],
    ['a log less', (world) => removeLog(world, { id: water(world).id })],
    ['a log that belongs to another day', (world) => set('logs', water(world), { day: TODAY })],
    ['the times of the night', (world) => set('logs', [...world.rows.logs.values()].at(-1)!, { meta: { from: h(23), to: h(6) } })],
    ['a tick', (world) => finishItem(world, { id: find(world, 'Read').id })],
    ['a tick less', (world) => reopenItem(world, { id: find(world, 'Gym').id })],
    ['another time of what was done', (world) => changeItem(world, { id: find(world, 'Gym').id, start_min: h(8) })],
    ['a new line', (world) => addItem(world, { title: 'Call', day: YESTERDAY })],
    ['a line less', (world) => removeItem(world, { id: find(world, 'Read').id })],
    ['a line that is dragged away', (world) => changeItem(world, { id: find(world, 'Read').id, day: TODAY })],
    ['another goal for that day', (world) => [goal(world, YESTERDAY)]],
  ])('a sealed one is sealed again after %s', (_, change) => {
    const world = seal(log(usual(), { metric: 'sleep_min', value: 420, day: YESTERDAY }))
    expect(daysToSeal(world)).toEqual([])
    const changed = after(world, change(world))
    expect(daysToSeal(changed)).toEqual([YESTERDAY])
    const again = seal(changed)
    expect(daysToSeal(again)).toEqual([])
    expect(rowOf(again)).toMatchObject({ score: scoreOf(again.rows, YESTERDAY), facts: factsOf(again.rows, YESTERDAY) })
  })

  test.each<[string, (world: World) => Change[]]>([
    ['another title', (world) => changeItem(world, { id: find(world, 'Read').id, title: 'Read a lot', note: 'Yes' })],
    ['another time of what was not done', (world) => changeItem(world, { id: find(world, 'Read').id, start_min: h(8) })],
    ['something on another day', (world) => logMetric(world, { metric: 'water_ml', value: 250 })],
    ['a goal that begins later', (world) => [goal(world, TODAY)]],
    ['another start of the day', (world) => changeProfile(world, { day_start: h(5), clock_24h: false })],
    ['one good thing', (world) => changeDay(world, YESTERDAY, { good_thing: 'Sun' })],
  ])('a sealed one stays as it is after %s', (_, change) => {
    const world = seal(usual())
    expect(daysToSeal(after(world, change(world)))).toEqual([])
  })

  test.each<[string, (world: World) => Change[]]>([
    ['another goal', (world) => setGoal(world, { metric: 'water_ml', value: 3000 })],
    ['another glass', (world) => changeSettings(world, { key: 'food', settings: { glass: 500 } })],
    ['a new habit', (world) => addHabit(world, { name: 'Walk' })],
    ['a habit that counts pages now', (world) => changeHabit(world, { id: habit(world, 'Stretch'), counts: 'pages' })],
    ['a habit on other days of the week', (world) => changeHabit(world, { id: habit(world, 'Tea'), weekdays: [1] })],
    ['a habit less', (world) => removeHabit(world, { id: habit(world, 'Tea') })],
  ])('%s from today on leaves the scores of the days before as they are', (_, change) => {
    const world = seal(withHabits())
    const score = rowOf(world)!.score
    // Lines 1 of 2, water 3 of 6 glasses, habits 1 of 2.
    expect(score).toBe(50)
    const changes = change(world)
    expect(changes).not.toEqual([])
    const changed = after(world, changes)
    expect(daysToSeal(changed)).toEqual([])
    expect(dayScoreOf(changed, YESTERDAY)).toBe(score)
    expect(rowOf(changed)).toEqual(rowOf(world))
    // Also when the day has to be sealed again for another reason, it gets the same score.
    const again = seal(log(changed, { metric: 'steps', value: 100, day: YESTERDAY }))
    expect(rowOf(again)!.score).toBe(score)
  })

  test('a line that a check-in moves on changes nothing', () => {
    const world = seal(usual())
    expect(daysToSeal(leave(world, 'Read', TODAY))).toEqual([])
    expect(daysToSeal(finish(leave(world, 'Read', TODAY), 'Read'))).toEqual([])
  })

  test('a seal of a newer version is left alone', () => {
    const world = seal(usual())
    const newer = after(world, set('days', rowOf(world)!, { score: 77, facts: { v: 2 } }))
    expect(daysToSeal(newer)).toEqual([])
    expect(sealDay(newer, { day: YESTERDAY })).toEqual([])
    expect(dayScoreOf(newer, YESTERDAY)).toBe(77)
  })

  test('all of them are sealed in a few steps, the oldest first', () => {
    let world = startedWorld()
    for (let back = 1; back <= 40; back++) world = log(world, { metric: 'water_ml', value: 250, day: addDays(TODAY, -back) })
    const first = sealDays(world)
    expect(new Set(first.map((change) => change.op === 'add' && (change.row as { day: Day }).day)).has(addDays(TODAY, -40))).toBe(true)
    world = after(world, first)
    expect(daysToSeal(world)).toHaveLength(9)
    world = after(world, sealDays(world))
    expect(sealDays(world)).toEqual([])
    expect(world.rows.days.size).toBe(40)
  })
})

describe('the score to show', () => {
  test('is the sealed one, also when the rules or a later version would say something else', () => {
    expect(dayScoreOf(withScore(seal(usual()), 77), YESTERDAY)).toBe(77)
  })

  test('is worked out as soon as something of the day was changed, before it is sealed again', () => {
    const world = seal(usual())
    expect(dayScoreOf(finish(world, 'Read'), YESTERDAY)).toBe(75)
    expect(dayScoreOf(startedWorld(), TODAY)).toBeNull()
  })

  test('is worked out as long as the day is not over, also when it was sealed in the evening', () => {
    const evening = seal(log(startedWorld(), { metric: 'water_ml', value: 750 }), TODAY)
    const other = withScore(evening, 77, TODAY)
    expect(dayScoreOf(other, TODAY)).toBe(50)
    const newer = after(other, set('days', rowOf(other, TODAY)!, { facts: { v: 2 } }))
    expect(dayScoreOf(newer, TODAY)).toBe(50)
  })
})

test('two years of days are looked through quickly', () => {
  const start = startedWorld()
  const metric_id = findMetric(start.rows, 'water_ml')!.id
  const changes: Change[] = []
  for (let back = 1; back <= 730; back++) {
    const day = addDays(TODAY, -back)
    for (let i = 0; i < 20; i++) changes.push(add(start, 'logs', { metric_id, day, value: 250 }))
    for (let i = 0; i < 10; i++) changes.push(add(start, 'items', { title: 'Line', day, status: 'done' }))
    changes.push(add(start, 'days', { day, facts: { v: 1, stamp: 'old' }, sealed_at: '2027-01-01T00:00:00.000Z' }))
  }
  let world = after(start, changes)
  const look = () => {
    // A click makes a new table of logs, so everything about them is worked out anew.
    world = log(world, { metric: 'water_ml', value: 250 })
    const before = Date.now()
    expect(daysToSeal(world)).toHaveLength(730)
    return Date.now() - before
  }
  // The best of a few, because a busy laptop is slow at times.
  expect(Math.min(...Array.from({ length: 5 }, look))).toBeLessThan(150)
})
