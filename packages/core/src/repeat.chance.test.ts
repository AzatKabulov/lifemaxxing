import { expect, test } from 'vitest'
import { addItem, changeItem, finishItem, removeItem, reopenItem, type RepeatingFields } from './actions.ts'
import { same, undo, type World } from './changes.ts'
import { usualOf } from './known.ts'
import { itemsOn } from './lines.ts'
import { changeFromHere, removeFromHere } from './repeat-actions.ts'
import { itemOf, itemsOfDay, occurrenceOf, type Repeat } from './repeat.ts'
import type { Item } from './rows.ts'
import { after, dice, startedWorld } from './testing.ts'
import { addDays, weekdayOf, type Day } from './time.ts'

const TODAY = '2027-03-10'
const on = (ago: number) => addDays(TODAY, ago)
const h = (hours: number) => hours * 60
const every = (rule: Partial<Repeat> & Pick<Repeat, 'every'>): Repeat => ({ step: 1, until: null, ...rule })

/** Only what is different is written down in full, because comparing thousands of lines word by word is slow. */
const expectSame = (is: unknown, was: unknown) => {
  if (same(is, was)) return
  expect(is).toEqual(was)
}

// Whatever happens to one day, no other day may change. And whatever changes from a day on, nothing before it may.
test.each(Array.from({ length: 40 }, (_, i) => i + 1))('all other days stay as they are (%i)', (start) => {
  const roll = dice(start)
  const pick = <Kind>(from: readonly Kind[]): Kind => from[roll(from.length)]!
  const rule = (): Repeat => ({
    ...pick([
      every({ every: 'day' }),
      every({ every: 'week', weekdays: [1, 3, 5] }),
      every({ every: 'day', step: 1 + roll(4) }),
      every({ every: 'week', step: 1 + roll(3), weekdays: [weekdayOf(on(roll(7))), weekdayOf(on(roll(7)))] }),
      every({ every: 'month', date: pick([9, 10, 11, 30, 31]) }),
    ]),
    until: roll(4) === 0 ? on(5 + roll(20)) : null,
  })
  const [FROM, DAYS] = [on(-12), 45]
  const all = Array.from({ length: DAYS }, (_, i) => addDays(FROM, i))
  const look = (world: World) => new Map(all.map((day) => [day, itemsOfDay(world.rows, day).toSorted((a, b) => (a.id < b.id ? -1 : 1))]))
  const compare = (before: World, now: World, stays: (day: Day, item: Item) => boolean) => {
    const [old, next] = [look(before), look(now)]
    for (const day of all) {
      const [was, is] = [old, next].map((world) => world.get(day)!.filter((item) => stays(day, item)))
      expectSame([day, is], [day, was])
    }
  }

  let world = startedWorld()
  for (const title of ['Gym', 'Read', 'Walk']) {
    const fields = { ...usualOf(world.rows, title), day: on(-roll(12)), start_min: h(7 + roll(9)), repeat: rule() }
    world = after(world, addItem(world, { title, ...fields }))
  }
  let steps = 0
  for (; steps < 25; steps++) {
    const items = all.flatMap((day) => itemsOn(world.rows, day))
    if (items.length === 0) break
    const { id, day } = pick(items)
    const to = on(roll(14))
    const its = occurrenceOf(world.rows, id)?.day ?? day!
    const from = its > TODAY ? its : TODAY
    const fields: RepeatingFields = { title: pick(['Gym', 'Read', 'Walk', 'Swim']), start_min: h(7 + roll(9)) }
    const one = pick([
      (now: World) => finishItem(now, { id }),
      (now: World) => reopenItem(now, { id }),
      (now: World) => changeItem(now, { id, ...fields }),
      (now: World) => changeItem(now, { id, day: to }),
      (now: World) => removeItem(now, { id }),
    ])
    const more = pick([
      (now: World) => changeFromHere(now, { id, ...fields }),
      (now: World) => changeFromHere(now, { id, repeat: rule() }),
      (now: World) => changeFromHere(now, { id, repeat: null }),
      (now: World) => removeFromHere(now, { id }),
    ])
    const isOne = roll(3) > 0
    const changes = (isOne ? one : more)(world)
    const next = after(world, changes)
    if (isOne) compare(world, next, (other) => other !== day && other !== to)
    else {
      // A day that was moved is still the day it has by the rule.
      const byRule = (item: Item) => occurrenceOf(world.rows, item.id)?.day ?? occurrenceOf(next.rows, item.id)?.day ?? item.day!
      compare(world, next, (other, item) => item.id !== id && (other < TODAY || byRule(item) < from))
    }
    compare(world, after(next, undo(next, changes)), () => true)
    // Every id leads to what is shown.
    for (const item of all.flatMap((other) => itemsOfDay(next.rows, other))) expectSame(itemOf(next.rows, item.id), item)
    world = next
  }
  expect(steps).toBeGreaterThan(5)
})
