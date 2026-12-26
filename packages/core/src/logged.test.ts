import { describe, expect, test } from 'vitest'
import { addItem, finishItem, logMetric, removeLog, reopenItem, type NewLog } from './actions.ts'
import { add, set, undo, type Tables, type World } from './changes.ts'
import { amountOn, hasLogs, lastLogOn, logsOn, sumOn, targetOn } from './logged.ts'
import { findMetric } from './start.ts'
import { after, startedWorld } from './testing.ts'

const TODAY = '2027-03-10'
const YESTERDAY = '2027-03-09'

const at = (world: World, clock: string): World => ({ ...world, now: new Date(`2027-03-10T${clock}:00.000Z`) })
const count = (world: World, ...logs: NewLog[]) => logs.reduce((now, log) => after(now, logMetric(now, log)), world)
const water = (ml: number, day = TODAY): NewLog => ({ metric: 'water_ml', value: ml, day })

describe('how much there was on a day', () => {
  test('is added up for water', () => {
    expect(amountOn(count(startedWorld(), water(250), water(500)).rows, 'water_ml', TODAY)).toBe(750)
  })

  test('is added up without crumbs, in whatever order the logs came', () => {
    expect(amountOn(count(startedWorld(), water(0.1), water(0.2), water(19.7)).rows, 'water_ml', TODAY)).toBe(20)
    expect(amountOn(count(startedWorld(), water(0.1), water(0.2)).rows, 'water_ml', TODAY)).toBe(0.3)
  })

  test('is the last one that was entered for steps, whatever time it was for', () => {
    const early = count(at(startedWorld(), '10:00'), { metric: 'steps', value: 4000, day: YESTERDAY })
    const late = count(at(early, '20:00'), { metric: 'steps', value: 3500, day: YESTERDAY })
    expect(amountOn(late.rows, 'steps', YESTERDAY)).toBe(3500)
    expect(lastLogOn(late.rows, 'steps', YESTERDAY)?.value).toBe(3500)
  })

  test('is one for a yes or no, also when there are two logs', () => {
    const world = startedWorld()
    const metric = add(world, 'metrics', { key: 'habit:one', name: 'Stretch', adds: 'check' })
    const own = metric.op === 'add' && metric.table === 'metrics' ? metric.row : undefined
    const ticked = (times: number) =>
      after(world, [metric, ...Array.from({ length: times }, () => add(world, 'logs', { metric_id: own!.id, day: TODAY, value: 1 }))])
    expect([0, 1, 2].map((times) => amountOn(ticked(times).rows, own!, TODAY))).toEqual([null, 1, 1])
  })

  test('leaves out other days and what was taken away', () => {
    const world = count(startedWorld(), water(250), water(1000, YESTERDAY))
    const [first] = world.rows.logs.keys()
    expect(amountOn(world.rows, 'water_ml', TODAY)).toBe(250)
    expect(amountOn(after(world, removeLog(world, { id: first! })).rows, 'water_ml', TODAY)).toBeNull()
  })

  test('is never less than nothing, whatever was taken away', () => {
    // A line counted 20 pages, 8 of them were taken away on the card, and then the line was opened again.
    let world = startedWorld()
    world = after(world, addItem(world, { title: 'Read', day: TODAY, amount: 20, metric_id: findMetric(world.rows, 'pages')!.id }))
    const [{ id } = { id: '' }] = world.rows.items.values()
    world = count(after(world, finishItem(world, { id })), { metric: 'pages', value: -8 })
    expect(amountOn(world.rows, 'pages', TODAY)).toBe(12)
    const step = reopenItem(world, { id })
    const opened = after(world, step)
    expect(amountOn(opened.rows, 'pages', TODAY)).toBe(0)
    // Whoever works out the next log needs the true sum.
    expect(sumOn(opened.rows, 'pages', TODAY)).toBe(-8)
    expect(amountOn(after(opened, undo(opened, step)).rows, 'pages', TODAY)).toBe(12)
    expect(amountOn(count(startedWorld(), { metric: 'steps', value: -5 }).rows, 'steps', TODAY)).toBe(0)
  })

  test('is unknown without any log, which is not the same as zero', () => {
    expect(amountOn(startedWorld().rows, 'steps', TODAY)).toBeNull()
    expect(amountOn(count(startedWorld(), { metric: 'steps', value: 0 }).rows, 'steps', TODAY)).toBe(0)
  })
})

test('the logs of a day come in the order in which they were entered', () => {
  const late = count(at(startedWorld(), '20:00'), water(1), water(2))
  const { rows } = count(at(late, '10:00'), water(3), water(4, YESTERDAY), { metric: 'mood', value: 5 })
  expect(logsOn(rows, 'water_ml', TODAY).map(({ value }) => value)).toEqual([3, 1, 2])
  expect(logsOn(rows, 'pages', TODAY)).toEqual([])
})

test('what was logged is right for every state, whatever was asked before', () => {
  const one = count(startedWorld(), water(250), water(500), { metric: 'steps', value: 4000 })
  const [first] = one.rows.logs.values()
  const more = count(one, water(1000, YESTERDAY))
  const moved = after(one, set('logs', first!, { day: YESTERDAY, value: 300 }))
  const less = after(one, removeLog(one, { id: first!.id }))
  const back = after(less, set('logs', less.rows.logs.get(first!.id)!, { deleted_at: null }))
  const steps = after(one, set('logs', first!, { metric_id: findMetric(one.rows, 'steps')!.id, value: 5 }))
  const said = (rows: Tables) => [YESTERDAY, TODAY].map((day) => amountOn(rows, 'water_ml', day))
  // Forwards, backwards and mixed, because each answer starts from the one before it.
  const states = [startedWorld(), one, more, moved, less, back, steps]
  const wanted = [[null, null], [null, 750], [1000, 750], [300, 500], [null, 500], [null, 750], [null, 500]]
  for (const order of [[0, 1, 2, 3, 4, 5, 6], [6, 5, 4, 3, 2, 1, 0], [4, 1, 5, 2, 6, 0, 3]]) {
    // A new map each time, so that nothing is known about it yet.
    for (const i of order) expect([i, said({ ...states[i]!.rows, logs: new Map(states[i]!.rows.logs) })]).toEqual([i, wanted[i]])
  }
  expect(logsOn(steps.rows, 'steps', TODAY)).toHaveLength(2)
  expect(logsOn(one.rows, 'steps', TODAY)).toHaveLength(1)
})

test('a day has logs as soon as anything was logged', () => {
  const world = count(startedWorld(), water(250, YESTERDAY))
  expect([YESTERDAY, TODAY].map((day) => hasLogs(world.rows, day))).toEqual([true, false])
  const [id] = world.rows.logs.keys()
  expect(hasLogs(after(world, removeLog(world, { id: id! })).rows, YESTERDAY)).toBe(false)
})

describe('a goal', () => {
  test('counts from its day on, so a new one never changes the past', () => {
    const world = startedWorld()
    const metric_id = findMetric(world.rows, 'water_ml')!.id
    const { rows } = after(world, [
      add(world, 'metric_targets', { metric_id, from_day: '2027-03-12', value: 3000 }),
      add(world, 'metric_targets', { metric_id, from_day: TODAY, value: 2000 }),
    ])
    expect([YESTERDAY, TODAY, '2027-03-11', '2027-03-12'].map((day) => targetOn(rows, 'water_ml', day)?.value)).toEqual([1500, 2000, 2000, 3000])
    expect(targetOn(rows, 'sleep_min', TODAY)).toMatchObject({ value: 420, value_to: 540 })
    expect(targetOn(rows, 'mood', TODAY)).toBeUndefined()
  })

  test('of zero is none, because that is how Undo takes one away', () => {
    const world = startedWorld()
    const metric_id = findMetric(world.rows, 'water_ml')!.id
    const { rows } = after(world, [add(world, 'metric_targets', { metric_id, from_day: TODAY, value: 0 })])
    expect(targetOn(rows, 'water_ml', TODAY)?.value).toBe(1500)
  })
})
