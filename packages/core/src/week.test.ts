import { describe, expect, test } from 'vitest'
import { addItem, finishItem, snoozeItem, type RepeatingFields } from './actions.ts'
import type { World } from './changes.ts'
import { addHabit } from './habit-actions.ts'
import { addTask } from './known.ts'
import { linesOf } from './lines.ts'
import { addProject, addStep } from './projects.ts'
import { findArea } from './start.ts'
import { after, dice, startedWorld } from './testing.ts'
import { formatClock } from './time.ts'
import {
  anytimeOn,
  areaOf,
  areasIn,
  blocksOn,
  LEAST,
  monthBeside,
  monthOf,
  monthWords,
  placeItem,
  placeWords,
  shareColumn,
  shortList,
  spanWords,
  startFrom,
  stepLonger,
  stepPlace,
  stretchItem,
  stretchTo,
  trayOf,
  type Block,
  type WeekPlace,
  type WeekStep,
} from './week.ts'

const WED = '2027-03-10'
const FRI = '2027-03-12'
const h = (hours: number, minutes = 0) => hours * 60 + minutes

const planned = (...lines: (RepeatingFields & { title: string })[]): World => {
  let world = startedWorld()
  for (const line of lines) world = after(world, addItem(world, { day: WED, ...line }))
  return world
}
const itemOf = (world: World, title: string) => [...world.rows.items.values()].find((item) => item.title === title)!
const idOf = (world: World, title: string) => itemOf(world, title).id
const place = (world: World, title: string, to: WeekPlace) => after(world, placeItem(world, { id: idOf(world, title), to }))
const stretch = (world: World, title: string, length_min: number) =>
  after(world, stretchItem(world, { id: idOf(world, title), length_min }))

const lanes = (...spans: [from: number, to: number][]) =>
  shareColumn(spans.map(([from, to]) => ({ from, to }))).map(({ lane, lanes }) => `${lane + 1}/${lanes}`)

describe('sharing a column', () => {
  test('alone, a block has all of it', () => {
    expect(lanes([0, 60])).toEqual(['1/1'])
    expect(lanes()).toEqual([])
  })

  test('one after the other is no overlap', () => {
    expect(lanes([0, 60], [60, 120])).toEqual(['1/1', '1/1'])
  })

  test('two at the same time stand side by side', () => {
    expect(lanes([0, 60], [30, 90])).toEqual(['1/2', '2/2'])
  })

  test('a third one takes the lane that got free', () => {
    expect(lanes([0, 60], [30, 180], [60, 120])).toEqual(['1/2', '2/2', '1/2'])
  })

  test('only those that hang together share', () => {
    expect(lanes([0, 60], [30, 90], [90, 120])).toEqual(['1/2', '2/2', '1/1'])
  })

  test('the order in which they are given does not matter', () => {
    expect(lanes([30, 90], [0, 60])).toEqual(['2/2', '1/2'])
  })

  test('by chance: nothing ever lies on something else, and no lane is wasted', () => {
    for (let seed = 1; seed <= 300; seed += 1) {
      const roll = dice(seed)
      const spans = Array.from({ length: 1 + roll(14) }, () => {
        const from = roll(40) * 15
        return { from, to: from + 15 * (1 + roll(12)) }
      })
      const shared = shareColumn(spans).map((share, i) => Object.assign(share, spans[i]!))
      // At one moment so many blocks really run at the same time.
      const most = Math.max(...shared.map((one) => shared.filter((other) => other.from <= one.from && one.from < other.to).length))
      for (const [i, a] of shared.entries()) {
        expect(a.lane).toBeLessThan(a.lanes)
        expect(a.lanes).toBeLessThanOrEqual(most)
        for (const b of shared.slice(i + 1)) {
          if (a.from >= b.to || b.from >= a.to) continue
          expect(a.lane).not.toBe(b.lane)
          expect(a.lanes).toBe(b.lanes)
        }
      }
    }
  })
})

const words = ({ line, from, to, lane, lanes }: Block) =>
  `${line.title} ${formatClock(from % 1440)}-${formatClock(to % 1440)} ${lane + 1}/${lanes}`

describe('the blocks of a day', () => {
  test('are its lines with a time, and the others stand above', () => {
    const world = planned(
      { title: 'Gym', start_min: h(14), length_min: 60 },
      { title: 'Call', start_min: h(14, 30), length_min: 45 },
      { title: 'Read' },
    )
    const lines = linesOf(world.rows, WED)
    expect(blocksOn(world.rows, lines).map(words)).toEqual(['Gym 14:00-15:00 1/2', 'Call 14:30-15:15 2/2'])
    expect(anytimeOn(lines).map(({ title }) => title)).toEqual(['Read'])
  })

  test('without a length they take half an hour, and short ones are drawn high enough to be read', () => {
    const world = planned({ title: 'Tea', start_min: h(9) }, { title: 'Pill', start_min: h(10), length_min: 5 })
    expect(LEAST).toBe(20)
    expect(blocksOn(world.rows, linesOf(world.rows, WED)).map(words)).toEqual(['Tea 09:00-09:30 1/1', 'Pill 10:00-10:20 1/1'])
  })

  test('after midnight they belong to the same day, and nothing is longer than the day', () => {
    const world = planned({ title: 'Film', start_min: h(1), length_min: 90 }, { title: 'Night shift', start_min: h(23), length_min: h(8) })
    expect(blocksOn(world.rows, linesOf(world.rows, WED)).map(({ line, from, to }) => [line.title, from, to])).toEqual([
      ['Night shift', h(23), h(28)],
      ['Film', h(25), h(26, 30)],
    ])
  })

  test('at the very end of the day a block still has its least height', () => {
    const world = planned({ title: 'Lock the door', start_min: h(3, 55), length_min: 5 })
    expect(blocksOn(world.rows, linesOf(world.rows, WED))).toMatchObject([{ from: h(28) - LEAST, to: h(28) }])
  })

  test('habits with a time are blocks too', () => {
    let world = startedWorld()
    world = after(world, addHabit(world, { name: 'Vitamin D', card: 'supplements', at_min: h(7, 30) }))
    expect(blocksOn(world.rows, linesOf(world.rows, WED)).map(words)).toEqual(['Vitamin D 07:30-07:50 1/1'])
  })
})

describe('where a dragged block begins', () => {
  const world = startedWorld()
  const start = (from: number | null, at: number, length = 60) =>
    formatClock(startFrom(world.rows, { start_min: from, length_min: length }, at))

  test('it goes in steps of a quarter of an hour', () => {
    expect(start(h(14), h(15, 5))).toBe('15:00')
    expect(start(h(14), h(15, 8))).toBe('15:15')
    expect(start(null, h(9, 50))).toBe('09:45')
  })

  test('straight to the side it keeps its exact time', () => {
    expect(start(h(14, 10), h(14, 10))).toBe('14:10')
    expect(start(h(14, 10), h(14, 16))).toBe('14:10')
    expect(start(h(14, 10), h(14, 20))).toBe('14:15')
  })

  test('it stays inside of the day', () => {
    expect(start(h(8), h(2))).toBe('04:00')
    expect(start(h(23), h(30))).toBe('03:00')
    expect(start(h(23), h(30), 5)).toBe('03:45')
    // It doesn't fit anywhere, so it begins with the day.
    expect(start(h(23), h(30), h(30))).toBe('04:00')
  })
})

describe('placing', () => {
  test('on another day and time', () => {
    const world = place(planned({ title: 'Pilates', start_min: h(18), length_min: 60 }), 'Pilates', { day: FRI, start_min: h(17) })
    expect(itemOf(world, 'Pilates')).toMatchObject({ day: FRI, start_min: h(17), length_min: 60, timing: 'fixed' })
  })

  test('a flexible one stays flexible inside of its window, and gets fixed outside of it', () => {
    const start = planned({ title: 'Gym', timing: 'flexible', start_min: h(14), length_min: 60, window_from: h(12), window_to: h(18) })
    expect(itemOf(place(start, 'Gym', { day: FRI, start_min: h(16) }), 'Gym')).toMatchObject({ timing: 'flexible', day: FRI, start_min: h(16) })
    expect(itemOf(place(start, 'Gym', { day: WED, start_min: h(20) }), 'Gym')).toMatchObject({ timing: 'fixed', window_from: null })
  })

  test('out of the tray it gets a day and a time, and back into it loses both', () => {
    let world = planned({ title: 'Buy milk', day: null })
    world = place(world, 'Buy milk', { day: FRI, start_min: h(9) })
    expect(itemOf(world, 'Buy milk')).toMatchObject({ day: FRI, start_min: h(9), timing: 'fixed' })
    world = place(world, 'Buy milk', null)
    expect(itemOf(world, 'Buy milk')).toMatchObject({ day: null, start_min: null, timing: 'anytime' })
  })

  test('above the hours it keeps the day but has no time', () => {
    const world = place(planned({ title: 'Read', start_min: h(20) }), 'Read', { day: FRI, start_min: null })
    expect(itemOf(world, 'Read')).toMatchObject({ day: FRI, start_min: null, timing: 'anytime' })
  })

  test('where it is already, nothing happens', () => {
    const world = planned({ title: 'Gym', start_min: h(14) }, { title: 'Read' }, { title: 'Milk', day: null })
    expect(placeItem(world, { id: idOf(world, 'Gym'), to: { day: WED, start_min: h(14) } })).toEqual([])
    expect(placeItem(world, { id: idOf(world, 'Read'), to: { day: WED, start_min: null } })).toEqual([])
    expect(placeItem(world, { id: idOf(world, 'Milk'), to: null })).toEqual([])
    expect(placeItem(world, { id: 'gone', to: { day: WED, start_min: null } })).toEqual([])
  })

  test('what is done stays where it was done', () => {
    let world = planned({ title: 'Gym', start_min: h(8) })
    world = after(world, finishItem(world, { id: idOf(world, 'Gym') }))
    expect(placeItem(world, { id: idOf(world, 'Gym'), to: { day: FRI, start_min: h(8) } })).toEqual([])
    expect(stretchItem(world, { id: idOf(world, 'Gym'), length_min: 90 })).toEqual([])
  })
})

describe('stretching', () => {
  const world = startedWorld()
  const length = (start: number, now: number | null, end: number) => stretchTo(world.rows, { start_min: start, length_min: now }, end)

  test('the end goes in steps of a quarter of an hour on the clock', () => {
    expect(length(h(14), 60, h(15, 35))).toBe(90)
    expect(length(h(14, 10), 60, h(15, 28))).toBe(80)
  })

  test('a hand that only trembles changes nothing', () => {
    expect(length(h(14), 50, h(14, 52))).toBe(50)
    expect(length(h(14), null, h(14, 33))).toBe(30)
  })

  test('it is never shorter than a quarter of an hour, and never longer than the day', () => {
    expect(length(h(14), 60, h(13))).toBe(15)
    expect(length(h(14, 10), 60, h(14, 12))).toBe(15)
    expect(length(h(2), 60, h(30))).toBe(120)
    expect(length(h(3, 50), 10, h(30))).toBe(10)
  })

  test('changes only how long it takes', () => {
    const now = stretch(planned({ title: 'Gym', start_min: h(14), length_min: 60 }), 'Gym', 90)
    expect(itemOf(now, 'Gym')).toMatchObject({ day: WED, start_min: h(14), length_min: 90, timing: 'fixed' })
  })

  test('a flexible one never jumps away. When it gets too long for its window, it is fixed', () => {
    const gym = { title: 'Gym', timing: 'flexible', start_min: h(16), length_min: 60, window_from: h(12), window_to: h(18) } as const
    expect(itemOf(stretch(planned(gym), 'Gym', 120), 'Gym')).toMatchObject({ start_min: h(16), length_min: 120, timing: 'flexible' })
    expect(itemOf(stretch(planned(gym), 'Gym', 150), 'Gym')).toMatchObject({ start_min: h(16), length_min: 150, timing: 'fixed' })
  })
})

const step = (world: World, title: string, by: WeekStep) => stepPlace(world, idOf(world, title), by)

describe('with the keys', () => {
  test('a block goes to the next quarter of an hour, or to the day beside it', () => {
    const world = planned({ title: 'Pilates', start_min: h(18), length_min: 60 }, { title: 'Bus', start_min: h(8, 10) })
    expect(step(world, 'Pilates', 'later')).toEqual({ day: WED, start_min: h(18, 15) })
    expect(step(world, 'Pilates', 'earlier')).toEqual({ day: WED, start_min: h(17, 45) })
    expect(step(world, 'Bus', 'later')).toEqual({ day: WED, start_min: h(8, 15) })
    expect(step(world, 'Bus', 'earlier')).toEqual({ day: WED, start_min: h(8) })
    expect(step(world, 'Bus', 'day after')).toEqual({ day: '2027-03-11', start_min: h(8, 10) })
    expect(step(world, 'Bus', 'day before')).toEqual({ day: '2027-03-09', start_min: h(8, 10) })
  })

  test('it stays inside of the day, also after midnight', () => {
    const world = planned({ title: 'Early', start_min: h(4) }, { title: 'Late', start_min: h(3), length_min: 60 }, { title: 'Party', start_min: h(23, 45) })
    expect(step(world, 'Early', 'earlier')).toBeUndefined()
    expect(step(world, 'Late', 'later')).toBeUndefined()
    expect(step(world, 'Party', 'later')).toEqual({ day: WED, start_min: 0 })
  })

  test('above the hours and back to a time that is free', () => {
    const world = planned({ title: 'Read', timing: 'anytime' }, { title: 'Work', start_min: h(9), length_min: 120, day: FRI })
    expect(step(world, 'Work', 'anytime')).toEqual({ day: FRI, start_min: null })
    expect(step(world, 'Read', 'earlier')).toBeUndefined()
    expect(step(world, 'Read', 'anytime')).toBeUndefined()
    const friday = place(world, 'Read', { day: FRI, start_min: null })
    expect(step(friday, 'Read', 'later')).toEqual({ day: FRI, start_min: h(11) })
    expect(step(friday, 'Read', 'day after')).toEqual({ day: '2027-03-13', start_min: null })
  })

  test('what is done, and what has no day, does not move', () => {
    const world = planned({ title: 'Gym', start_min: h(9) }, { title: 'Milk', day: null })
    expect(step(after(world, finishItem(world, { id: idOf(world, 'Gym') })), 'Gym', 'later')).toBeUndefined()
    expect(step(world, 'Milk', 'later')).toBeUndefined()
  })

  test('the end goes to the next quarter of an hour too', () => {
    const { rows } = planned()
    const longer = (start_min: number, length_min: number | null, by: 1 | -1) => stepLonger(rows, { start_min, length_min }, by)
    expect(longer(h(9), 60, 1)).toBe(75)
    expect(longer(h(9), 60, -1)).toBe(45)
    expect(longer(h(9), 50, 1)).toBe(60)
    expect(longer(h(9), 50, -1)).toBe(45)
    expect(longer(h(9), 15, -1)).toBe(15)
    expect(longer(h(9), 10, -1)).toBe(10)
    expect(longer(h(9), null, 1)).toBe(45)
    expect(longer(h(3), 60, 1)).toBe(60)
  })
})

describe('the words of a move', () => {
  const start = planned({ title: 'Pilates', start_min: h(18), length_min: 60 }, { title: 'Milk', day: null }, { title: 'Read' })
  const said = (title: string, change: (world: World) => World) => {
    const now = change(start)
    return placeWords(now, itemOf(start, title), itemOf(now, title))
  }
  const to = (title: string, goal: WeekPlace) => said(title, (world) => place(world, title, goal))

  test('say only what is new', () => {
    expect(to('Pilates', { day: FRI, start_min: h(18) })).toBe('Pilates: Wed to Fri')
    expect(to('Pilates', { day: WED, start_min: h(17) })).toBe('Pilates: 18:00 to 17:00')
    expect(to('Pilates', { day: FRI, start_min: h(17) })).toBe('Pilates: Wed 18:00 to Fri 17:00')
  })

  test('say the date when the weekday alone could be both', () => {
    expect(to('Pilates', { day: '2027-03-17', start_min: h(18) })).toBe('Pilates: Wed 10 Mar to Wed 17 Mar')
  })

  test('with and without a time, a day and a length', () => {
    expect(to('Milk', { day: FRI, start_min: h(9) })).toBe('Milk: Fri 09:00')
    expect(to('Milk', { day: FRI, start_min: null })).toBe('Milk: Fri, anytime')
    expect(to('Read', { day: WED, start_min: h(9) })).toBe('Read: anytime to 09:00')
    expect(to('Read', { day: FRI, start_min: null })).toBe('Read: Wed to Fri')
    expect(to('Pilates', { day: FRI, start_min: null })).toBe('Pilates: Wed 18:00 to Fri, anytime')
    expect(to('Pilates', null)).toBe('Pilates is a quick task now')
    expect(said('Pilates', (world) => stretch(world, 'Pilates', 90))).toBe('Pilates: 60 min to 90 min')
  })

  test('follow the clock of the owner', () => {
    const [profile] = start.rows.profiles.values()
    const world = { ...start, rows: { ...start.rows, profiles: new Map([[profile!.id, { ...profile!, clock_24h: false }]]) } }
    const now = place(world, 'Pilates', { day: WED, start_min: h(17) })
    expect(placeWords(now, itemOf(world, 'Pilates'), itemOf(now, 'Pilates'))).toBe('Pilates: 6:00 pm to 5:00 pm')
  })
})

const areaIn = (world: World) => areaOf(world.rows, linesOf(world.rows, WED)[0]!)?.key

describe('the area of a line', () => {
  test('is its own, else the one of its project', () => {
    const start = startedWorld()
    const work = findArea(start.rows, 'work')!.id
    expect(areaIn(planned({ title: 'Gym', area_id: work }))).toBe('work')
    expect(areaIn(planned({ title: 'Gym' }))).toBeUndefined()

    let world = after(start, addProject(start, { name: 'Website', area_id: work }))
    const [project] = world.rows.projects.values()
    world = after(world, addStep(world, { project_id: project!.id, title: 'Draw a logo' }))
    world = place(world, 'Draw a logo', { day: WED, start_min: h(9) })
    const { rows } = world
    const items = new Map([...rows.items].map(([id, item]) => [id, { ...item, area_id: null }]))
    expect(areaIn({ ...world, rows: { ...rows, items } })).toBe('work')
  })

  test('is the one of the habit for a habit', () => {
    let world = startedWorld()
    world = after(world, addHabit(world, { name: 'Stretch', at_min: h(7), area_id: findArea(world.rows, 'body')!.id }))
    expect(areaIn(world)).toBe('body')
  })
})

const spanned = (from: string, to: string) => spanWords(startedWorld(), from, to)

describe('the words for some days', () => {
  test('name the month once, and the year only when it is another one', () => {
    expect(spanned('2027-03-08', '2027-03-14')).toBe('8 to 14 March')
    expect(spanned('2027-03-29', '2027-04-04')).toBe('29 March to 4 April')
    expect(spanned('2028-03-06', '2028-03-12')).toBe('6 to 12 March 2028')
    expect(spanned('2027-12-27', '2028-01-02')).toBe('27 December 2027 to 2 January 2028')
  })
})

const runs = (world: World, day: string) =>
  linesOf(world.rows, day).flatMap(({ title, id, start_min }) => (title === 'Run' ? [{ id, start_min }] : []))

describe('one day of what repeats', () => {
  const start = planned({ title: 'Run', start_min: h(7), length_min: 30, repeat: { every: 'day', step: 1, until: null } })

  test('is moved alone, and all others stay', () => {
    const [friday] = runs(start, FRI)
    const world = after(start, placeItem(start, { id: friday!.id, to: { day: FRI, start_min: h(18) } }))
    expect(runs(world, FRI)).toEqual([{ id: friday!.id, start_min: h(18) }])
    expect(runs(world, WED)).toEqual(runs(start, WED))
    expect(runs(world, '2027-03-13')).toEqual(runs(start, '2027-03-13'))
  })

  test('on another day it stands beside the one that belongs there, and its own day is empty', () => {
    const [friday] = runs(start, FRI)
    const world = after(start, placeItem(start, { id: friday!.id, to: { day: '2027-03-13', start_min: h(18) } }))
    expect(runs(world, FRI)).toEqual([])
    expect(runs(world, '2027-03-13').map(({ start_min }) => start_min)).toEqual([h(7), h(18)])
    expect(stepPlace(world, friday!.id, 'day before')).toEqual({ day: FRI, start_min: h(18) })
  })

  test('is stretched alone', () => {
    const [friday] = runs(start, FRI)
    const world = after(start, stretchItem(start, { id: friday!.id, length_min: 60 }))
    const lengthOn = (day: string) => linesOf(world.rows, day).find(({ title }) => title === 'Run')?.length_min
    expect([lengthOn(WED), lengthOn(FRI)]).toEqual([30, 60])
  })
})

describe('the month', () => {
  test('has only whole weeks', () => {
    const march = monthOf('2027-03-10')
    expect(march.map((week) => week.length)).toEqual([7, 7, 7, 7, 7])
    expect([march[0]![0], march.at(-1)!.at(-1)]).toEqual(['2027-03-01', '2027-04-04'])
    expect(monthOf('2027-03-31', 7)[0]![0]).toBe('2027-02-28')
    expect(monthOf('2027-02-14')).toHaveLength(4)
    expect(monthOf('2027-05-01')).toHaveLength(6)
  })

  test('before and after it begin on their first day', () => {
    expect(monthBeside('2027-03-31', 1)).toBe('2027-04-01')
    expect(monthBeside('2027-03-31', -1)).toBe('2027-02-01')
    expect(monthBeside('2027-12-10', 1)).toBe('2028-01-01')
    expect(monthBeside('2027-01-10', -1)).toBe('2026-12-01')
  })

  test('says the year only when it is another one', () => {
    const world = planned()
    expect(monthWords(world, '2027-04-01')).toBe('April')
    expect(monthWords(world, '2028-04-01')).toBe('April 2028')
  })

  test('a day shows what fits, and how many more there are', () => {
    expect(shortList(['a', 'b', 'c'], 3)).toEqual({ shown: ['a', 'b', 'c'], more: 0 })
    expect(shortList(['a', 'b', 'c', 'd'], 3)).toEqual({ shown: ['a', 'b'], more: 2 })
    expect(shortList([], 3)).toEqual({ shown: [], more: 0 })
  })
})

describe('the tray', () => {
  test('has what is open and has no day: quick tasks, and the steps of projects', () => {
    let world = planned({ title: 'Gym', start_min: h(9) })
    for (const title of ['Milk', 'Stamps', 'Later']) world = after(world, addTask(world, { title }))
    world = after(world, snoozeItem(world, { id: idOf(world, 'Later') }))
    world = after(world, finishItem(world, { id: idOf(world, 'Stamps') }))
    world = after(world, addProject(world, { name: 'Website' }))
    world = after(world, addProject(world, { name: 'Empty' }))
    const project_id = [...world.rows.projects.values()].find(({ name }) => name === 'Website')!.id
    for (const title of ['Draft', 'Pictures', 'Words']) world = after(world, addStep(world, { project_id, title }))
    world = place(world, 'Pictures', { day: FRI, start_min: null })
    const tray = trayOf(world)
    expect(tray.map(({ project, items }) => [project?.name ?? null, items.map(({ title }) => title)])).toEqual([
      [null, ['Milk']],
      ['Website', ['Draft', 'Words']],
    ])
  })

  test('is empty when everything has a day', () => {
    expect(trayOf(planned({ title: 'Gym' }))).toEqual([])
  })
})

describe('only some areas', () => {
  test('without a choice everything is in, also what has no area', () => {
    const { rows } = startedWorld()
    const [body, mind] = [findArea(rows, 'body')!, findArea(rows, 'mind')!]
    const world = planned({ title: 'Gym', area_id: body.id }, { title: 'Read', area_id: mind.id }, { title: 'Bus', area_id: null })
    const seen = (...keys: string[]) => linesOf(world.rows, WED).filter(areasIn(world.rows, keys)).map(({ title }) => title)
    expect(seen()).toHaveLength(3)
    expect(seen('body')).toEqual(['Gym'])
    expect(seen('body', 'mind')).toHaveLength(2)
    expect(seen('money')).toEqual([])
  })
})
