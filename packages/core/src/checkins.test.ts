import { describe, expect, test } from 'vitest'
import { addItem, changeItem, changeProfile, finishItem, logMetric, removeItem, type ItemFields } from './actions.ts'
import { apply, set, undo, type Change, type World } from './changes.ts'
import {
  addBigThing,
  beginCheckIn,
  bigThingIdeas,
  bigThingsOf,
  finishCheckIn,
  leftoversOf,
  placeLeftovers,
  saveGoodThing,
  setBigThings,
  standOf,
  type LeftoverPlace,
} from './checkins.ts'
import { quickTasksOf } from './day.ts'
import { changeDay, dayRowOf, type CheckIn } from './days.ts'
import { itemsOn } from './lines.ts'
import { addProject, addStep } from './projects.ts'
import type { Item } from './rows.ts'
import { dayRingsOf, dayScoreOf, daysToSeal } from './sealing.ts'
import { after, startedWorld } from './testing.ts'
import { addDays, type Day } from './time.ts'

// It is Wednesday, 10 March 2027, 09:00. The planner was opened for the first time two weeks ago.
const TODAY = '2027-03-10'
const YESTERDAY = '2027-03-09'
const TOMORROW = '2027-03-11'
const h = (hours: number, minutes = 0) => hours * 60 + minutes

const at = (world: World, clock: string, day: Day = TODAY): World => ({ ...world, now: new Date(`${day}T${clock}:00.000Z`) })
const old = () => at(startedWorld({ now: '2027-02-24T09:00:00.000Z' }), '09:00')
const plan = (world: World, title: string, fields: ItemFields = {}) => after(world, addItem(world, { title, day: YESTERDAY, ...fields }))
const find = (world: World, title: string): Item => [...world.rows.items.values()].find((item) => item.title === title)!
const finish = (world: World, title: string) => after(world, finishItem(world, { id: find(world, title).id }))
const begin = (world: World, which: CheckIn, day = TODAY) => after(world, beginCheckIn(world, { which, day }))
const close = (world: World, which: CheckIn, day = TODAY) => after(world, finishCheckIn(world, { which, day }))
const place = (world: World, title: string, to: LeftoverPlace, day = YESTERDAY) =>
  after(world, placeLeftovers(world, [{ id: find(world, title).id, day, to }]))
const back = (world: World, step: Change[]) => after(world, undo(after(world, []), step))
const titles = (items: readonly Item[]) => items.map(({ title }) => title)
const lines = (world: World) => [...world.rows.items.values()]

/** Yesterday with one line that was done and two that are left over. */
const usual = () => plan(plan(finish(plan(old(), 'Done'), 'Done'), 'Gym', { start_min: h(14), length_min: 60 }), 'Read')

const pick = (world: World, ...names: string[]) =>
  after(world, setBigThings(world, { day: TODAY, ids: names.map((title) => find(world, title).id) }))
const big = ({ rows }: World) => titles(bigThingsOf(rows, TODAY))

describe('the morning check-in', () => {
  test('opens on the first visit of a day, until the evening', () => {
    expect(standOf(old(), 'morning')).toBe('opens')
    expect(standOf(at(old(), '04:00'), 'morning')).toBe('opens')
    expect(standOf(at(old(), '20:59'), 'morning')).toBe('opens')
    expect(standOf(at(old(), '21:00'), 'morning')).toBe('hidden')
  })

  test('is not there yet in the middle of the night, because it is still the day before', () => {
    expect(standOf(at(old(), '03:59'), 'morning')).toBe('hidden')
  })

  test('never opens twice, and what was left in the middle can be gone on with', () => {
    const begun = begin(old(), 'morning')
    expect(standOf(begun, 'morning')).toBe('waits')
    expect(dayRowOf(begun.rows, TODAY)).toMatchObject({ morning_at: '2027-03-10T09:00:00.000Z', morning_skipped: true })
    // A second tab asks a moment later, and gets nothing.
    expect(beginCheckIn(at(begun, '09:01'), { which: 'morning', day: TODAY })).toEqual([])
    expect(standOf(at(begun, '09:00', TOMORROW), 'morning')).toBe('opens')
  })

  test('is done when it was finished, and stays done', () => {
    const done = close(at(begin(old(), 'morning'), '09:02'), 'morning')
    expect(standOf(done, 'morning')).toBe('done')
    expect(dayRowOf(done.rows, TODAY)).toMatchObject({ morning_at: '2027-03-10T09:02:00.000Z', morning_skipped: false })
    expect(beginCheckIn(done, { which: 'morning', day: TODAY })).toEqual([])
    expect(finishCheckIn(at(done, '10:00'), { which: 'morning', day: TODAY })).toEqual([])
  })

  test('only waits on the first day ever, and is not there without a planner', () => {
    expect(standOf(startedWorld(), 'morning')).toBe('waits')
    expect(standOf(at(startedWorld(), '09:00', TOMORROW), 'morning')).toBe('opens')
    expect(standOf({ ...old(), rows: { ...old().rows, profiles: new Map() } }, 'morning')).toBe('hidden')
  })
})

describe('the evening check-in', () => {
  test('invites from the evening time on, until the day is over', () => {
    expect(standOf(at(old(), '20:59'), 'evening')).toBe('hidden')
    expect(standOf(at(old(), '21:00'), 'evening')).toBe('opens')
    expect(standOf(at(old(), '03:59', TOMORROW), 'evening')).toBe('opens')
    expect(standOf(at(old(), '04:00', TOMORROW), 'evening')).toBe('hidden')
  })

  test('follows the evening time of the owner, also when that is after midnight', () => {
    const late = after(old(), changeProfile(old(), { evening_at: h(1) }))
    expect(standOf(at(late, '23:00'), 'evening')).toBe('hidden')
    expect(standOf(at(late, '23:00'), 'morning')).toBe('opens')
    expect(standOf(at(late, '01:00', TOMORROW), 'evening')).toBe('opens')
  })

  test('waits after "Not today", and is done after the end', () => {
    const evening = begin(at(old(), '21:00'), 'evening')
    expect(standOf(evening, 'evening')).toBe('waits')
    expect(standOf(close(evening, 'evening'), 'evening')).toBe('done')
    expect(standOf(close(evening, 'evening'), 'morning')).toBe('hidden')
  })

  test('seals the day in the same step, and Undo takes both back', () => {
    const world = at(after(old(), logMetric(old(), { metric: 'water_ml', value: 750 })), '21:30')
    const step = finishCheckIn(world, { which: 'evening', day: TODAY })
    const done = after(world, step)
    expect(dayRowOf(done.rows, TODAY)).toMatchObject({ evening_skipped: false, score: 50, sealed_at: null })
    const undone = back(done, step)
    expect(dayRowOf(undone.rows, TODAY)).toMatchObject({ evening_at: null, score: null, facts: null, sealed_at: null })
    expect(standOf(undone, 'evening')).toBe('opens')
  })

  test('that is finished once more seals what came in between', () => {
    const first = close(at(old(), '21:30'), 'evening')
    expect(dayRowOf(first.rows, TODAY)).toMatchObject({ evening_at: '2027-03-10T21:30:00.000Z', score: null, sealed_at: null })
    const more = after(first, logMetric(first, { metric: 'water_ml', value: 750 }))
    expect(dayRowOf(close(at(more, '22:00'), 'evening').rows, TODAY)).toMatchObject({ evening_at: '2027-03-10T21:30:00.000Z', score: 50 })
  })

  test('that is finished at one minute past four belongs to its own day', () => {
    const world = at(after(old(), logMetric(old(), { metric: 'water_ml', value: 750 })), '04:01', TOMORROW)
    const { rows } = close(world, 'evening')
    expect(dayRowOf(rows, TODAY)).toMatchObject({ evening_skipped: false, score: 50 })
    expect(dayRowOf(rows, TOMORROW)).toBeUndefined()
  })
})

test('no check-in can be done for a day that has not come', () => {
  expect(beginCheckIn(old(), { which: 'morning', day: TOMORROW })).toEqual([])
  expect(finishCheckIn(old(), { which: 'evening', day: TOMORROW })).toEqual([])
})

test('one good thing is kept as it was written, but tidy enough for the database', () => {
  const save = (world: World, text: string) => after(world, saveGoodThing(world, { day: TODAY, text }))
  const world = save(old(), '  Sun\nand \u0000coffee ')
  expect(dayRowOf(world.rows, TODAY)?.good_thing).toBe('Sun\nand coffee')
  expect(dayRowOf(save(world, 'x'.repeat(3000)).rows, TODAY)?.good_thing).toHaveLength(2000)
  expect(dayRowOf(save(world, ' ').rows, TODAY)?.good_thing).toBe('')
  expect(saveGoodThing(old(), { day: TODAY, text: '' })).toEqual([])
})

describe('leftovers', () => {
  test('are the open lines of yesterday in their order, but nothing that was done, removed or is only a step of something', () => {
    let world = plan(plan(plan(plan(old(), 'Read'), 'Gym', { start_min: h(14) }), 'Call', { start_min: h(9) }), 'Done')
    world = finish(plan(plan(plan(world, 'Gone'), 'Step', { parent_id: find(world, 'Read').id }), 'Today', { day: TODAY }), 'Done')
    world = after(world, removeItem(world, { id: find(world, 'Gone').id }))
    expect(titles(leftoversOf(world, { which: 'morning', day: TODAY }))).toEqual(['Call', 'Read', 'Gym'])
  })

  test('reach back to the last check-in that was finished, and never more than a week', () => {
    let world = old()
    for (let days = 0; days <= 9; days++) world = plan(world, `${days} days ago`, { day: addDays(TODAY, -days) })
    const all = (now: World) => titles(leftoversOf(now, { which: 'morning', day: TODAY })).map((title) => Number.parseInt(title, 10))
    expect(all(world)).toEqual([1, 2, 3, 4, 5, 6, 7])
    expect(all(close(world, 'morning', addDays(TODAY, -3)))).toEqual([1, 2, 3])
    expect(all(close(world, 'evening', YESTERDAY))).toEqual([1])
    expect(all(begin(world, 'evening', YESTERDAY))).toEqual([1, 2, 3, 4, 5, 6, 7])
    // The evening of today can be opened once more, and still asks about the days before.
    expect(titles(leftoversOf(close(at(world, '21:30'), 'evening'), { which: 'evening', day: TODAY }))).toHaveLength(8)
    // The one that is open right now has not asked yet.
    expect(all(begin(world, 'morning'))).toEqual([1, 2, 3, 4, 5, 6, 7])
  })

  test('of the evening are the ones of today too, but not what is still to come', () => {
    let world = at(old(), '21:00')
    for (const [title, start_min, length_min] of [['Gym', h(14), 60], ['Film', h(20, 30), 90], ['Bed', h(22, 30), 5], ['Late', h(0, 30), 5]] as const) {
      world = plan(world, title, { day: TODAY, start_min, length_min })
    }
    world = plan(plan(world, 'Read', { day: TODAY }), 'Yesterday')
    const evening = (now: World) => titles(leftoversOf(now, { which: 'evening', day: TODAY }))
    expect(evening(world)).toEqual(['Read', 'Gym', 'Yesterday'])
    expect(evening(close(world, 'morning'))).toEqual(['Read', 'Gym'])
    expect(evening(at(world, '22:35'))).toEqual(['Read', 'Gym', 'Film', 'Bed', 'Yesterday'])
    // The check-in was opened before four, and it is a minute later now.
    expect(evening(close(at(world, '04:01', TOMORROW), 'morning'))).toEqual(['Read', 'Gym', 'Film', 'Bed', 'Late'])
  })
})

describe('placing a leftover', () => {
  test('on a day keeps its time, and its old day keeps its score', () => {
    const before = usual()
    const world = place(before, 'Gym', { day: TODAY })
    expect(find(world, 'Gym')).toMatchObject({ day: TODAY, start_min: h(14), length_min: 60, timing: 'fixed', status: 'open' })
    expect(titles(itemsOn(world.rows, YESTERDAY))).toEqual(['Done', 'Read'])
    expect(dayRingsOf(world.rows, YESTERDAY)).toEqual(dayRingsOf(before.rows, YESTERDAY))
    expect(dayScoreOf(world, YESTERDAY)).toBe(dayScoreOf(before, YESTERDAY))
    expect([...world.rows.item_days.values()]).toMatchObject([
      { item_id: find(world, 'Gym').id, day: YESTERDAY, status: 'skipped', moved_to: TODAY, start_min: h(14), length_min: 60 },
    ])
  })

  test('on today, a time that is over becomes any time', () => {
    const world = place(plan(old(), 'Early run', { start_min: h(8) }), 'Early run', { day: TODAY })
    expect(find(world, 'Early run')).toMatchObject({ day: TODAY, timing: 'anytime', start_min: null })
    const tomorrow = place(plan(old(), 'Early run', { start_min: h(8) }), 'Early run', { day: TOMORROW })
    expect(find(tomorrow, 'Early run')).toMatchObject({ day: TOMORROW, start_min: h(8) })
  })

  test('on today, a flexible one looks for a new place in its window, as long as that is open', () => {
    const flexible = (clock: string) => {
      const world = plan(old(), 'Walk', { timing: 'flexible', window_from: h(8), window_to: h(12), start_min: h(8), length_min: 30 })
      return find(place(at(world, clock), 'Walk', { day: TODAY }), 'Walk')
    }
    expect(flexible('10:05')).toMatchObject({ timing: 'flexible', start_min: h(10, 15), window_from: h(8), window_to: h(12) })
    expect(flexible('07:00')).toMatchObject({ timing: 'flexible', start_min: h(8) })
    expect(flexible('12:30')).toMatchObject({ timing: 'anytime', start_min: null, window_from: null })
  })

  test('for later makes it a quick task that shows from tomorrow on', () => {
    const world = place(usual(), 'Gym', 'later')
    expect(find(world, 'Gym')).toMatchObject({ day: null, start_min: null, snoozed_until: TOMORROW })
    expect(titles(quickTasksOf(world.rows, TODAY))).toEqual([])
    expect(titles(quickTasksOf(world.rows, TOMORROW))).toEqual(['Gym'])
  })

  test('for later leaves a step of a project with its project', () => {
    let world = after(old(), addProject(old(), { name: 'House' }))
    const project_id = [...world.rows.projects.keys()][0]!
    world = place(plan(world, 'Paint', { project_id }), 'Paint', 'later')
    expect(find(world, 'Paint')).toMatchObject({ day: null, project_id, snoozed_until: null })
  })

  test('dropping takes it off the list, and nothing asks about it again', () => {
    const before = usual()
    const world = place(before, 'Read', 'drop')
    expect(find(world, 'Read')).toMatchObject({ status: 'dropped', day: YESTERDAY })
    expect(titles(leftoversOf(world, { which: 'morning', day: TODAY }))).toEqual(['Gym'])
    expect(dayScoreOf(world, YESTERDAY)).toBe(dayScoreOf(before, YESTERDAY))
    expect(world.rows.item_days.size).toBe(0)
  })

  test('all of them is one step with one Undo', () => {
    const before = usual()
    const step = placeLeftovers(
      before,
      leftoversOf(before, { which: 'morning', day: TODAY }).map(({ id }) => ({ id, day: YESTERDAY, to: { day: TODAY } })),
    )
    const world = after(before, step)
    expect(titles(itemsOn(world.rows, TODAY))).toEqual(['Read', 'Gym'])
    expect(new Set(itemsOn(world.rows, TODAY).map(({ sort }) => sort)).size).toBe(2)
    expect(back(world, step).rows.items).toEqual(before.rows.items)
    expect(titles(leftoversOf(back(world, step), { which: 'morning', day: TODAY }))).toEqual(['Read', 'Gym'])
  })

  const ANSWERS: LeftoverPlace[] = [{ day: TODAY }, { day: TOMORROW }, 'later', 'drop', { day: YESTERDAY }]
  test.each(ANSWERS)('another answer counts as if it was the only one (%j)', (last) => {
    const start = at(usual(), '07:00')
    const only = place(start, 'Gym', last)
    for (const first of ANSWERS) {
      const world = place(place(start, 'Gym', first), 'Gym', last)
      const told = ({ rows }: World) => {
        const { day, start_min, length_min, timing, status } = find({ ...world, rows }, 'Gym')
        return { day, start_min, length_min, timing, status, rings: dayRingsOf(rows, YESTERDAY) }
      }
      expect(told(world)).toEqual(told(only))
    }
  })

  test('does nothing with what is done, gone, on another day or a wrong id', () => {
    const world = usual()
    const to = { day: TODAY }
    expect(placeLeftovers(world, [{ id: 'gone', day: YESTERDAY, to }])).toEqual([])
    expect(placeLeftovers(world, [{ id: find(world, 'Done').id, day: YESTERDAY, to }])).toEqual([])
    expect(placeLeftovers(world, [{ id: find(world, 'Gym').id, day: TODAY, to: 'drop' }])).toEqual([])
    const removed = after(world, removeItem(world, { id: find(world, 'Gym').id }))
    expect(placeLeftovers(removed, [{ id: find(world, 'Gym').id, day: YESTERDAY, to }])).toEqual([])
    expect(placeLeftovers(world, [{ id: find(world, 'Gym').id, day: YESTERDAY, to: { day: YESTERDAY } }])).toEqual([])
  })

  test('does nothing any more when the line was finished on its new day', () => {
    // Another laptop did it, while the question was still open here.
    const world = finish(place(usual(), 'Gym', { day: TODAY }), 'Gym')
    const { id } = find(world, 'Gym')
    for (const to of ANSWERS) expect(placeLeftovers(world, [{ id, day: YESTERDAY, to }])).toEqual([])
  })

  test('an old day keeps its seal, whatever happens to the line on its new day', () => {
    const start = usual()
    const sealed = close(start, 'evening', YESTERDAY)
    expect(daysToSeal(sealed)).toEqual([])
    const moved = place(place(sealed, 'Gym', { day: TODAY }), 'Read', 'later')
    const id = find(moved, 'Gym').id
    const later = [moved, finish(moved, 'Gym'), after(moved, removeItem(moved, { id })), after(moved, changeItem(moved, { id, day: TOMORROW }))]
    for (const world of later) expect(daysToSeal(world)).toEqual([])
  })
})

describe('3 big things', () => {
  test('are kept in their order, each once and three at most', () => {
    let world = old()
    for (const title of ['A', 'B', 'C', 'D']) world = plan(world, title, { day: TODAY })
    expect(big(pick(world, 'C', 'A', 'C'))).toEqual(['C', 'A'])
    expect(big(pick(world, 'A', 'B', 'C', 'D'))).toEqual(['A', 'B', 'C'])
    expect(big(pick(pick(world, 'A', 'B'), 'B'))).toEqual(['B'])
    expect(setBigThings(world, { day: TODAY, ids: ['gone'] })).toEqual([])
  })

  test('stand on the list of the day', () => {
    const world = pick(plan(plan(old(), 'Quick', { day: null }), 'Leftover'), 'Quick', 'Leftover')
    expect(titles(itemsOn(world.rows, TODAY)).toSorted()).toEqual(['Leftover', 'Quick'])
    expect(dayRingsOf(world.rows, YESTERDAY)[0]).toMatchObject({ key: 'plan', have: 0, of: 1 })
  })

  test('leave what is done on the day on which it was done', () => {
    const done = finish(finish(plan(plan(old(), 'Done'), 'Early', { day: TOMORROW }), 'Done'), 'Early')
    const world = pick(plan(done, 'Read'), 'Done', 'Early', 'Read')
    expect(big(world)).toEqual(['Done', 'Early', 'Read'])
    expect(find(world, 'Done')).toMatchObject({ day: YESTERDAY, status: 'done' })
    expect(find(world, 'Early')).toEqual(find(done, 'Early'))
    expect(find(world, 'Read')).toMatchObject({ day: TODAY })
  })

  test('leave out what was removed, and Undo brings back the ones before', () => {
    const world = pick(plan(plan(old(), 'A', { day: TODAY }), 'B', { day: TODAY }), 'A')
    const step = setBigThings(world, { day: TODAY, ids: [find(world, 'A').id, find(world, 'B').id] })
    const both = after(world, step)
    expect(big(both)).toEqual(['A', 'B'])
    expect(big(back(both, step))).toEqual(['A'])
    expect(big(after(both, removeItem(both, { id: find(both, 'A').id })))).toEqual(['B'])
  })

  test('with "by Friday" is for this day, and due then', () => {
    const world = old()
    const next = after(world, addBigThing(world, { day: TODAY, text: 'report by friday' }))
    expect(big(next)).toEqual(['Report'])
    const [report] = bigThingsOf(next.rows, TODAY)
    expect(report).toMatchObject({ day: TODAY })
    expect(report!.due_day! > TODAY).toBe(true)
  })

  test('can be something new, with a time when one is typed', () => {
    const type = (world: World, text: string) => after(world, addBigThing(world, { day: TODAY, text }))
    let world = type(type(old(), 'report 10:00'), 'call the bank and the landlord')
    expect(big(world)).toEqual(['Report', 'Call the bank and the landlord'])
    expect(find(world, 'Report')).toMatchObject({ day: TODAY, start_min: h(10) })
    // What means something else to the text box is only words here.
    world = type(world, '2 glasses')
    expect(big(world).at(-1)).toBe('2 glasses')
    expect(world.rows.logs.size).toBe(0)
    // One field is one big thing, also when the text box would make two lines of it.
    const two = type(old(), 'report, slides')
    expect(big(two)).toEqual(['report, slides'])
    expect(lines(two)).toHaveLength(1)
    // The words are not lost when three are there already.
    world = type(world, 'One more')
    expect(big(world)).toEqual(['Report', 'Call the bank and the landlord', '2 glasses'])
    expect(find(world, 'One more')).toMatchObject({ day: TODAY, status: 'open' })
    expect(addBigThing(old(), { day: TODAY, text: '  ' })).toEqual([])
    expect(find(type(old(), 'pack tomorrow'), 'pack tomorrow')).toMatchObject({ day: TODAY })
  })

  test('can be found among what is due, moved here, planned, next in a project, and quick', () => {
    let world = after(old(), addProject(old(), { name: 'House' }))
    const project_id = [...world.rows.projects.keys()][0]!
    world = after(world, addStep(world, { project_id, title: 'Paint' }))
    world = after(world, addStep(world, { project_id, title: 'Clean up' }))
    world = plan(plan(world, 'Quick', { day: null }), 'Short', { day: TODAY, length_min: 10 })
    world = plan(plan(world, 'Long', { day: TODAY, length_min: 90 }), 'Leftover', { length_min: 5 })
    world = plan(plan(world, 'Tax', { day: null, due_day: TODAY }), 'Not yet', { day: null, due_day: TOMORROW })
    world = place(world, 'Leftover', { day: TODAY })
    const ideas = (now: World) => titles(bigThingIdeas(now, TODAY))
    expect(ideas(world)).toEqual(['Tax', 'Leftover', 'Long', 'Short', 'Paint', 'Quick'])
    expect(ideas(finish(pick(world, 'Long'), 'Short'))).toEqual(['Tax', 'Leftover', 'Paint', 'Quick', 'Not yet'])
    expect(ideas(old())).toEqual([])
  })

  test('what is due comes first, the oldest first, and never a small step', () => {
    let world = plan(plan(old(), 'Rent', { day: null, due_day: TODAY }), 'Tax', { day: addDays(TODAY, 3), due_day: YESTERDAY })
    world = plan(plan(world, 'Print it', { day: null, due_day: TODAY, parent_id: find(world, 'Tax').id }), 'Leftover')
    world = plan(world, 'Next week', { day: null, due_day: addDays(TODAY, 7) })
    expect(titles(bigThingIdeas(world, TODAY))).toEqual(['Tax', 'Rent', 'Leftover', 'Next week'])
    // Picked, it is on the list of today.
    expect(find(pick(world, 'Tax'), 'Tax')).toMatchObject({ day: TODAY, due_day: YESTERDAY })
  })
})

/** The same numbers again for the same start. */
const dice = (start: number) => {
  let state = start
  return (sides: number) => {
    state = Math.imul(state ^ (state >>> 15), 0x2c1b3c6d) + 0x9e3779b9
    return ((state ^ (state >>> 16)) >>> 0) % sides
  }
}

test.each([1, 2, 3, 4, 5, 6])('however leftovers are placed, no score of an old day changes, and Undo gives all of it back (%i)', (start) => {
  const roll = dice(start)
  const some = <Kind>(from: readonly Kind[]): Kind => from[roll(from.length)]!
  let world = old()
  for (let i = 0; i < 12; i++) {
    world = plan(world, `Line ${i}`, { day: addDays(TODAY, -1 - roll(3)), start_min: some([null, roll(1440)]), length_min: some([null, 30, 90]) })
    if (roll(3) === 0) world = finish(world, `Line ${i}`)
  }
  const days = [1, 2, 3].map((ago) => addDays(TODAY, -ago))
  const scores = (now: World) => days.map((day) => [dayScoreOf(now, day), dayRingsOf(now.rows, day)])
  const [firstScores, firstLines] = [scores(world), lines(world)]
  const steps: Change[][] = []
  const homes = new Map(lines(world).map(({ id, day }) => [id, day!]))
  for (let i = 0; i < 40; i++) {
    const [id, day] = some([...homes])
    const to = some<LeftoverPlace>([{ day: TODAY }, { day: TOMORROW }, 'later', 'drop'])
    const item = world.rows.items.get(id)!
    // On its new day the line lives on like any other.
    const isAway = item.day !== day && item.status === 'open' && !item.deleted_at
    const step = isAway && roll(4) === 0 ? some([finishItem, removeItem])(world, { id }) : placeLeftovers(world, [{ id, day, to }])
    steps.push(step)
    world = { ...world, rows: apply(world.rows, step) }
    expect(scores(world)).toEqual(firstScores)
  }
  for (const step of steps.toReversed()) world = back(world, step)
  expect(scores(world)).toEqual(firstScores)
  expect(lines(world)).toEqual(firstLines)
})

test('a row of the day that another device has begun is only changed', () => {
  const world = old()
  const other = after(world, changeDay(world, TODAY, { good_thing: 'Sun' }))
  const { rows } = after(other, beginCheckIn(world, { which: 'morning', day: TODAY }))
  expect(rows.days.size).toBe(1)
  expect(dayRowOf(rows, TODAY)).toMatchObject({ good_thing: 'Sun', morning_skipped: true })
  expect(set('days', dayRowOf(rows, TODAY)!, { good_thing: 'Sun' })).toEqual([])
})
