import { describe, expect, test } from 'vitest'
import { addItem, changeItem, changeProfile, type ItemFields } from './actions.ts'
import { add, type World } from './changes.ts'
import { moveItem } from './move.ts'
import { removeProject } from './projects.ts'
import { linesOf } from './lines.ts'
import { after, startedWorld } from './testing.ts'
import { changeWords, lineWords } from './words.ts'

const TODAY = '2027-03-10'
const h = (hours: number, minutes = 0) => hours * 60 + minutes

const withLine = (fields: ItemFields, world = startedWorld()): World =>
  after(world, addItem(world, { title: 'Gym', day: TODAY, ...fields }))
const theLine = (world: World) => [...world.rows.items.values()][0]!
const words = (fields: ItemFields, world?: World) => {
  const next = withLine(fields, world)
  return lineWords(next.rows, linesOf(next.rows, TODAY)[0]!, TODAY)
}

describe('the small words under a line', () => {
  test('say how fixed it is and how long it takes', () => {
    expect(words({ start_min: h(16, 30), length_min: 20 })).toBe('fixed, 20 min')
    expect(words({ start_min: h(16, 30), length_min: 150 })).toBe('fixed, 2 h 30 min')
    expect(words({ start_min: h(16, 30) })).toBe('fixed')
  })

  test('say between which times a flexible line may lie', () => {
    const flexible = { timing: 'flexible', window_from: h(12), window_to: h(18), length_min: 60 } as const
    expect(words(flexible)).toBe('flexible, 12:00 to 18:00')
    const world = startedWorld()
    expect(words(flexible, after(world, changeProfile(world, { clock_24h: false })))).toBe('flexible, 12:00 pm to 6:00 pm')
  })

  test('are only the length without a time, or nothing at all', () => {
    expect(words({ length_min: 30 })).toBe('30 min')
    expect(words({})).toBe('')
  })
})

const changed = (fields: ItemFields, change: ItemFields) => {
  const world = withLine(fields)
  const next = after(world, changeItem(world, { id: theLine(world).id, ...change }))
  return changeWords(next, theLine(world), theLine(next))
}

describe('what a message says after a change', () => {
  test('the new time', () => {
    expect(changed({ start_min: h(14) }, { start_min: h(15) })).toBe('Gym moved to 15:00')
    expect(changed({}, { start_min: h(15) })).toBe('Gym moved to 15:00')
    expect(changed({ start_min: h(14) }, { timing: 'anytime' })).toBe('Gym moved to Anytime')
  })

  test('the new day, and its time only when that is new too', () => {
    expect(changed({ start_min: h(14) }, { day: '2027-03-11' })).toBe('Gym moved to tomorrow')
    expect(changed({ start_min: h(14) }, { day: '2027-03-12', start_min: h(15) })).toBe('Gym moved to Fri 12 Mar 15:00')
    expect(changed({ start_min: h(14) }, { day: '2027-03-11', timing: 'anytime' })).toBe('Gym moved to tomorrow')
    expect(changed({ day: null }, { day: TODAY })).toBe('Gym moved to today')
    expect(changed({}, { day: '2027-03-11', title: 'Swim' })).toBe('Swim moved to tomorrow')
  })

  test('until when it is due, if nothing was moved', () => {
    expect(changed({}, { due_day: '2027-03-12' })).toBe('Gym is due Fri 12 Mar')
    expect(changed({}, { due_day: '2027-03-11', title: 'Swim' })).toBe('Swim is due tomorrow')
    expect(changed({}, { due_day: '2027-03-12', day: '2027-03-11' })).toBe('Gym moved to tomorrow')
    expect(changed({ due_day: '2027-03-12' }, { due_day: null })).toBe('Gym changed')
  })

  test('a step of a project without a day is back with its project', () => {
    const world = startedWorld()
    const inProject = after(world, [add(world, 'projects', { id: 'my-project', name: 'Paint' })])
    const planned = withLine({ project_id: 'my-project' }, inProject)
    const next = after(planned, changeItem(planned, { id: theLine(planned).id, day: null }))
    expect(changeWords(next, theLine(planned), theLine(next))).toBe('Gym waits in its project now')
    // A project that was removed keeps nothing waiting.
    const alone = after(next, removeProject(next, { id: 'my-project' }))
    expect(changeWords(alone, theLine(planned), theLine(next))).toBe('Gym is a quick task now')
  })

  test('without a day it is a quick task', () => {
    expect(changed({ start_min: h(14) }, { day: null })).toBe('Gym is a quick task now')
    expect(changed({}, { day: null, title: 'Swim' })).toBe('Swim is a quick task now')
    expect(changed({ day: null }, { title: 'Swim' })).toBe('Swim changed')
  })

  test('only that it moved, when it has another place without a time', () => {
    let world = withLine({})
    world = after(world, addItem(world, { title: 'Read', day: TODAY }))
    const [gym, read] = [...world.rows.items.values()]
    const next = after(world, moveItem(world, { id: read!.id, to: { group: 'anytime', before: gym!.id } }))
    expect(changeWords(next, read!, next.rows.items.get(read!.id)!)).toBe('Read moved')
  })

  test('only that it changed, with its new name', () => {
    expect(changed({}, { title: 'Gym with a friend' })).toBe('Gym with a friend changed')
    expect(changed({ start_min: h(14) }, { length_min: 90 })).toBe('Gym changed')
  })
})
