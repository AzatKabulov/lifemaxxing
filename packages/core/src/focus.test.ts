import { describe, expect, test } from 'vitest'
import { addItem, changeItem, finishItem, reopenItem } from './actions.ts'
import { undo, type Change, type World } from './changes.ts'
import {
  addPreset,
  changePreset,
  countRounds,
  currentRound,
  dueRounds,
  focusTasks,
  goOnFocus,
  lastRound,
  minutesDone,
  pauseFocus,
  presetsOf,
  presetWords,
  removePreset,
  roundAt,
  roundsOn,
  startFocus,
  stopFocus,
  timeLeft,
  usualPreset,
} from './focus.ts'
import { addTask } from './known.ts'
import { itemsOn } from './lines.ts'
import { sumOn } from './logged.ts'
import type { FocusSession } from './rows.ts'
import { findMetric } from './start.ts'
import { after, startedWorld } from './testing.ts'

const TODAY = '2027-03-10'
const START = Date.parse('2027-03-10T09:00:00.000Z')
/** The same planner, so many minutes after nine. */
const at = (world: World, minutes: number): World => ({ ...world, now: new Date(START + minutes * 60_000) })
const does = (world: World, act: (now: World) => Change[]) => after(world, act(world))
const total = (world: World, day = TODAY) => sumOn(world.rows, 'focus_min', day)
const rounds = (world: World): FocusSession[] => [...world.rows.focus_sessions.values()]
const only = (world: World) => rounds(world)[0]!
const CLASSIC = { work_min: 25, break_min: 5 }
const begin = (world = startedWorld(), item_id: string | null = null) => does(world, (now) => startFocus(now, { ...CLASSIC, item_id }))
const made = (work_min: number, break_min: number) => presetsOf(does(startedWorld(), (now) => addPreset(now, { work_min, break_min })).rows)[4]

describe('the times to pick', () => {
  test('are the four of the plan at the start', () => {
    expect(presetsOf(startedWorld().rows).map(presetWords)).toEqual(['Classic 25/5', 'Deep 50/10', 'Long 90/20', 'Quick 10/2'])
  })

  test('get new ones at the end, with or without a name and a break', () => {
    let world = does(startedWorld(), (now) => addPreset(now, { work_min: 45, break_min: 15 }))
    world = does(world, (now) => addPreset(now, { name: '  Piano \n time ', work_min: 30, break_min: 0 }))
    expect(presetsOf(world.rows).map(presetWords).slice(4)).toEqual(['45/15', 'Piano time 30'])
  })

  test('can be changed and removed, also the first four, and Undo brings them back', () => {
    const world = startedWorld()
    const [classic, deep] = presetsOf(world.rows)
    const changed = does(world, (now) => changePreset(now, { id: classic!.id, name: '', work_min: 28 }))
    expect(presetWords(presetsOf(changed.rows)[0]!)).toBe('28/5')
    const step = removePreset(changed, { id: deep!.id })
    const removed = after(changed, step)
    expect(presetsOf(removed.rows)).toHaveLength(3)
    expect(changePreset(removed, { id: deep!.id, work_min: 5 })).toEqual([])
    expect(removePreset(removed, { id: deep!.id })).toEqual([])
    expect(presetsOf(after(removed, undo(removed, step)).rows)).toHaveLength(4)
  })

  test('always fit into the database', () => {
    expect(made(0, -3)).toMatchObject({ work_min: 1, break_min: 0 })
    expect(made(7000, 7000)).toMatchObject({ work_min: 600, break_min: 240 })
    expect(made(24.6, 4.4)).toMatchObject({ work_min: 25, break_min: 4 })
    expect(made(Number.NaN, Number.NaN)).toMatchObject({ work_min: 25, break_min: 5 })
  })
})

const picks = ({ rows }: World) => usualPreset(rows) && presetWords(usualPreset(rows)!)

test('the times of the last round are picked before anybody picks, or else the first', () => {
  let world = startedWorld()
  expect(picks(world)).toBe('Classic 25/5')
  world = does(world, (now) => startFocus(now, { work_min: 90, break_min: 20 }))
  expect(picks(world)).toBe('Long 90/20')
  world = does(world, (now) => removePreset(now, { id: usualPreset(now.rows)!.id }))
  expect(picks(world)).toBe('Classic 25/5')
  for (const { id } of presetsOf(world.rows)) world = does(world, (now) => removePreset(now, { id }))
  expect(picks(world)).toBeUndefined()
})

describe('a round', () => {
  test('knows its end, so any clock can say how it stands', () => {
    const round = only(begin())
    expect(round).toMatchObject({ started_at: '2027-03-10T09:00:00.000Z', ends_at: '2027-03-10T09:25:00.000Z', paused_at: null })
    const stands = (minutes: number) => {
      const { is, left, part } = roundAt(round, new Date(START + minutes * 60_000))
      return [is, left / 60_000, part]
    }
    expect(stands(0)).toEqual(['work', 25, 1])
    expect(stands(10)).toEqual(['work', 15, 0.6])
    expect(stands(25)).toEqual(['break', 5, 1])
    expect(stands(29)).toEqual(['break', 1, 0.2])
    expect(stands(30)).toEqual(['over', 0, 0])
    // A clock that was set back.
    expect(stands(-60)).toEqual(['work', 25, 1])
  })

  test('without a break is over at its end', () => {
    const world = does(startedWorld(), (now) => startFocus(now, { work_min: 10, break_min: 0 }))
    expect(roundAt(only(world), at(world, 9).now).is).toBe('work')
    expect(roundAt(only(world), at(world, 10).now).is).toBe('over')
  })

  test('says the time that is left like a clock', () => {
    expect([0, 1, 999, 1000, 1001, 59_000, 60_000, 25 * 60_000, 600 * 60_000].map(timeLeft)).toEqual([
      '00:00', '00:01', '00:01', '00:01', '00:02', '00:59', '01:00', '25:00', '600:00',
    ])
  })

  test('waits as long as it should, and goes on from the same place', () => {
    let world = begin()
    world = does(at(world, 10), pauseFocus)
    expect(roundAt(only(world), at(world, 300).now)).toMatchObject({ is: 'paused', left: 15 * 60_000, part: 0.6 })
    expect(dueRounds(at(world, 300))).toEqual([])
    expect(pauseFocus(at(world, 20))).toEqual([])
    world = does(at(world, 300), goOnFocus)
    expect(only(world)).toMatchObject({ paused_at: null, ends_at: new Date(START + 315 * 60_000).toISOString() })
    expect(goOnFocus(at(world, 301))).toEqual([])
    expect(minutesDone(only(world), at(world, 305).now)).toBe(15)
    expect(total(does(at(world, 315), countRounds))).toBe(25)
  })

  test('is the only one that runs: a new one ends the old one and keeps its minutes', () => {
    const first = begin()
    const step = startFocus(at(first, 12), { work_min: 50, break_min: 10 })
    const world = after(at(first, 12), step)
    expect(currentRound(world)?.work_min).toBe(50)
    expect(total(world)).toBe(12)
    const back = after(world, undo(world, step))
    expect(currentRound(back)?.work_min).toBe(25)
    expect(total(back)).toBe(0)
  })

  test('for something that is gone is simply focus, and its lengths always fit', () => {
    const world = does(startedWorld(), (now) => startFocus(now, { work_min: 9999, break_min: -1, item_id: 'gone' }))
    expect(only(world)).toMatchObject({ item_id: null, work_min: 600, break_min: 0 })
  })

  test('taken back, it is not there and never counts', () => {
    const world = startedWorld()
    const step = startFocus(world, CLASSIC)
    const back = after(after(world, step), undo(after(world, step), step))
    expect(currentRound(back)).toBeUndefined()
    expect(lastRound(back.rows)).toBeUndefined()
    expect(countRounds(at(back, 60))).toEqual([])
  })
})

describe('a round that is over', () => {
  test('counts once, with the right minutes, also when nobody was there', () => {
    const world = at(begin(), 24)
    expect(countRounds(world)).toEqual([])
    const later = at(world, 60 * 40)
    const counted = does(later, countRounds)
    expect(total(counted)).toBe(25)
    expect([...counted.rows.logs.values()]).toMatchObject([{ day: TODAY, value: 25, source: 'timer', source_id: only(world).id, at: '2027-03-10T09:00:00.000Z' }])
    expect(countRounds(at(counted, 9999))).toEqual([])
    expect(roundsOn(counted.rows, TODAY)).toBe(1)
  })

  test('is the same log on two laptops, so it never counts twice', () => {
    const world = at(begin(), 30)
    const here = countRounds(world)
    const there = countRounds({ ...at(world, 45), newId: () => 'another' })
    expect(total(after(after(world, here), there))).toBe(25)
  })

  test('belongs to the day on which it began', () => {
    const night = startedWorld({ now: '2027-03-11T03:50:00.000Z' })
    const world = does(night, (now) => startFocus(now, CLASSIC))
    const counted = does({ ...world, now: new Date('2027-03-11T09:00:00.000Z') }, countRounds)
    expect([total(counted), total(counted, '2027-03-11')]).toEqual([25, 0])
  })

  test('stays away after Undo', () => {
    const world = at(begin(), 26)
    const step = countRounds(world)
    const back = after(after(world, step), undo(after(world, step), step))
    expect(total(back)).toBe(0)
    expect(countRounds(back)).toEqual([])
    expect(roundsOn(back.rows, TODAY)).toBe(0)
  })

  test('still counts when the break was ended first', () => {
    const world = does(at(begin(), 26), stopFocus)
    expect(currentRound(world)).toBeUndefined()
    expect(total(does(at(world, 27), countRounds))).toBe(25)
  })

  test('several of them count each on its own', () => {
    let world = begin()
    world = does(at(world, 40), (now) => startFocus(now, { work_min: 10, break_min: 2 }))
    expect(total(does(at(world, 100), countRounds))).toBe(35)
  })
})

describe('a round that is stopped', () => {
  test('keeps its whole minutes', () => {
    const world = does(at(begin(), 18.9), stopFocus)
    expect(currentRound(world)).toBeUndefined()
    expect(total(world)).toBe(18)
    expect(countRounds(at(world, 60))).toEqual([])
  })

  test('in its first minute counts nothing', () => {
    const world = does(at(begin(), 0.9), stopFocus)
    expect([total(world), world.rows.logs.size]).toEqual([0, 0])
    expect(countRounds(at(world, 60))).toEqual([])
  })

  test('while it waits only counts what was done before', () => {
    const waiting = does(at(begin(), 7), pauseFocus)
    expect(total(does(at(waiting, 50), stopFocus))).toBe(7)
  })

  test('runs on after Undo, counts in full, and stays away when that is taken back too', () => {
    const running = at(begin(), 10)
    const step = stopFocus(running)
    const back = after(after(running, step), undo(after(running, step), step))
    expect([currentRound(back)?.id, total(back)]).toEqual([only(running).id, 0])
    // It can be stopped once more, or run to its end.
    expect(total(does(at(back, 12), stopFocus))).toBe(12)
    const over = at(back, 30)
    const counting = countRounds(over)
    const counted = after(over, counting)
    expect(total(counted)).toBe(25)
    const without = after(counted, undo(counted, counting))
    expect(total(without)).toBe(0)
    expect(countRounds(without)).toEqual([])
  })

  test('on another laptop is not counted in full on this one', () => {
    const stopped = does(at(begin(), 10), stopFocus)
    // This one has not heard that it was stopped, but it has the log.
    const [round] = rounds(begin())
    const old = { ...stopped, rows: { ...stopped.rows, focus_sessions: new Map([[round!.id, round!]]) } }
    expect(countRounds(at(old, 60))).toEqual([])
  })
})

const planned = (length_min = 90) => {
  const world = startedWorld()
  const metric_id = findMetric(world.rows, 'focus_min')!.id
  return does(world, (now) => addItem(now, { title: 'Deep work', day: TODAY, length_min, metric_id }))
}
const task = (world: World, title = 'Deep work') => [...world.rows.items.values()].find((item) => item.title === title)!.id
const tick = (world: World, title?: string) => does(world, (now) => finishItem(now, { id: task(now, title) }))
/** So many rounds for this task, one after the other. */
const focused = (world: World, count: number, title?: string) => {
  let now = world
  for (let i = 0; i < count; i += 1) {
    now = begin(at(now, i * 30), task(world, title))
    now = does(at(now, i * 30 + 25), countRounds)
  }
  return now
}

describe('a round for a task', () => {
  test('and its tick together count its length, and not more', () => {
    const world = tick(focused(planned(), 2))
    expect(total(world)).toBe(90)
    const open = does(world, (now) => reopenItem(now, { id: task(now) }))
    expect(total(open)).toBe(50)
    expect(total(tick(open))).toBe(90)
  })

  test('that took longer than planned counts what was really done', () => {
    expect(total(tick(focused(planned(40), 2)))).toBe(50)
  })

  test('ticked in the middle of its round still counts its length once', () => {
    const world = planned()
    const ticked = tick(at(begin(world, task(world)), 20))
    expect(total(ticked)).toBe(90)
    const over = at(ticked, 25)
    const step = countRounds(over)
    const counted = after(over, step)
    expect(total(counted)).toBe(90)
    expect(total(after(counted, undo(counted, step)))).toBe(90)
  })

  test('that was done before is something new', () => {
    const ticked = at(tick(planned()), 5)
    const again = begin(ticked, task(ticked))
    expect(total(does(at(again, 30), countRounds))).toBe(115)
  })

  test('says nothing about another task, but one without a task does', () => {
    const two = does(planned(), (now) => addItem(now, { title: 'Study', day: TODAY, length_min: 60, metric_id: findMetric(now.rows, 'focus_min')!.id }))
    expect(total(tick(focused(two, 1, 'Study')))).toBe(25 + 90)
    expect(total(tick(tick(focused(two, 1, 'Study')), 'Study'))).toBe(60 + 90)
    const free = does(at(begin(two), 25), countRounds)
    expect(total(tick(free))).toBe(90)
    // What the first task has used is gone for the second one.
    expect(total(tick(tick(free), 'Study'))).toBe(90 + 60)
  })

  test('can be for everything of today that is open, and for the quick tasks', () => {
    let world = tick(planned())
    for (const [title, day] of [['Write', TODAY], ['Later', '2027-03-11']] as const) world = does(world, (now) => addItem(now, { title, day }))
    world = does(world, (now) => addTask(now, { title: 'Buy milk' }))
    expect(focusTasks(world).map(({ title }) => title)).toEqual(['Write', 'Buy milk'])
  })

  test('that repeats keeps its name: this one day gets a row, which the round can point to', () => {
    const world = does(startedWorld(), (now) => addItem(now, { title: 'Piano', day: TODAY, repeat: { every: 'day', step: 1, until: null } }))
    const piano = focusTasks(world).find(({ title }) => title === 'Piano')!
    expect(world.rows.items.has(piano.id)).toBe(false)
    const step = startFocus(world, { ...CLASSIC, item_id: piano.id })
    // The task is written first, or the database would not know what the round points to.
    expect(step.map(({ table }) => table)).toEqual(['items', 'focus_sessions'])
    const running = after(world, step)
    expect(only(running).item_id).toBe(piano.id)
    expect(running.rows.items.get(piano.id)).toMatchObject({ title: 'Piano', day: TODAY, status: 'open' })
    expect(itemsOn(running.rows, TODAY).filter(({ title }) => title === 'Piano')).toHaveLength(1)

    const back = after(running, undo(running, step))
    expect(currentRound(back)).toBeUndefined()
    expect(itemsOn(back.rows, TODAY).filter(({ title }) => title === 'Piano')).toHaveLength(1)
    expect(only(does(back, (now) => startFocus(now, { ...CLASSIC, item_id: piano.id }))).item_id).toBe(piano.id)
  })

  test('that counts nothing only counts the round', () => {
    const world = does(startedWorld(), (now) => addItem(now, { title: 'Write', day: TODAY, length_min: 60 }))
    expect(total(tick(focused(world, 1, 'Write'), 'Write'))).toBe(25)
  })

  test('keeps its minutes on the day when the task moves on', () => {
    const world = focused(planned(), 1)
    const moved = does(world, (now) => changeItem(now, { id: task(now), day: '2027-03-11' }))
    expect(total(moved)).toBe(25)
  })
})
