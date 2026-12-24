import { describe, expect, test } from 'vitest'
import { add, apply, NO_ROWS, set, undo, type Change, type World } from './changes.ts'
import { BLANK, type Item } from './rows.ts'
import { makeWorld } from './testing.ts'

const after = (world: World, changes: readonly Change[]): World => ({ ...world, rows: apply(world.rows, changes) })
const itemOf = (world: World, id: string): Item => world.rows.items.get(id)!

/** A world with one item, "Gym" at 14:00. */
function withGym() {
  const world = makeWorld()
  const gym = add(world, 'items', { id: 'gym', title: 'Gym', day: '2027-03-10', start_min: 840, timing: 'fixed' })
  return after(world, [gym])
}

describe('a change', () => {
  test('that adds starts with the values of the database', () => {
    const world = makeWorld({ now: '2027-03-10T09:00:00.000Z' })
    expect(add(world, 'items', { title: 'Gym' })).toEqual({
      op: 'add',
      table: 'items',
      row: {
        ...BLANK.items,
        id: '00000000-0000-4000-9000-000000000001',
        user_id: world.userId,
        created_at: '2027-03-10T09:00:00.000Z',
        title: 'Gym',
      },
    })
  })

  test('that sets holds only what is different, before and after', () => {
    const gym = itemOf(withGym(), 'gym')
    expect(set('items', gym, { title: 'Gym', start_min: 900, length_min: 60 })).toEqual([
      { op: 'set', table: 'items', id: 'gym', before: { start_min: 840, length_min: null }, after: { start_min: 900, length_min: 60 } },
    ])
  })

  test('is none at all when nothing is different', () => {
    const gym = itemOf(withGym(), 'gym')
    expect(set('items', gym, { title: 'Gym', repeat: null })).toEqual([])
    const weekly = { ...gym, repeat: { every: 'week', weekdays: [1, 3] } }
    expect(set('items', weekly, { repeat: { weekdays: [1, 3], every: 'week' } })).toEqual([])
    expect(set('items', weekly, { repeat: { every: 'week', weekdays: [1, 3, 5] } })).toHaveLength(1)
  })
})

describe('applying changes', () => {
  test('shows new rows and changed fields, and leaves the rows before as they were', () => {
    const before = withGym()
    const world = after(before, set('items', itemOf(before, 'gym'), { start_min: 900 }))
    expect(itemOf(world, 'gym')).toEqual({ ...itemOf(before, 'gym'), start_min: 900 })
    expect(itemOf(before, 'gym').start_min).toBe(840)
  })

  test('makes only the tables new that were touched', () => {
    const before = withGym()
    const world = after(before, set('items', itemOf(before, 'gym'), { start_min: 900 }))
    expect(world.rows.items).not.toBe(before.rows.items)
    expect(world.rows.logs).toBe(before.rows.logs)
    expect(apply(before.rows, [])).toBe(before.rows)
  })

  test('a row that is already there wins over a second one with the same id', () => {
    const before = withGym()
    const world = after(before, [add(before, 'items', { id: 'gym', title: 'Something else' })])
    expect(itemOf(world, 'gym').title).toBe('Gym')
  })

  test('a change of a row that is not there does nothing', () => {
    const lost: Change = { op: 'set', table: 'items', id: 'lost', before: {}, after: { title: 'Lost' } }
    expect(apply(NO_ROWS, [lost]).items.size).toBe(0)
  })
})

describe('Undo', () => {
  test('hides a new row, because nothing is ever deleted', () => {
    const world = makeWorld()
    const step = [add(world, 'items', { id: 'gym', title: 'Gym' })]
    const later = { ...after(world, step), now: new Date('2027-03-10T09:05:00Z') }
    expect(undo(later, step)).toEqual([
      { op: 'set', table: 'items', id: 'gym', before: { deleted_at: null }, after: { deleted_at: '2027-03-10T09:05:00.000Z' } },
    ])
  })

  test('puts changed fields back', () => {
    const before = withGym()
    const step = set('items', itemOf(before, 'gym'), { start_min: 900, length_min: 60 })
    const world = after(before, step)
    expect(after(world, undo(world, step)).rows).toEqual(before.rows)
  })

  test('leaves a field alone that was changed again since then', () => {
    const before = withGym()
    const step = set('items', itemOf(before, 'gym'), { title: 'Gym with a friend', start_min: 900 })
    const moved = after(before, step)
    const newer = after(moved, set('items', itemOf(moved, 'gym'), { start_min: 1000 }))
    const world = after(newer, undo(newer, step))
    expect(itemOf(world, 'gym')).toMatchObject({ title: 'Gym', start_min: 1000 })
  })

  test('takes back several changes of one row in one step', () => {
    const before = withGym()
    const first = set('items', itemOf(before, 'gym'), { start_min: 900 })
    const second = set('items', itemOf(after(before, first), 'gym'), { start_min: 1000 })
    const world = after(before, [...first, ...second])
    expect(after(world, undo(world, [...first, ...second])).rows).toEqual(before.rows)
  })

  test('brings a hidden row back', () => {
    const before = withGym()
    const step = set('items', itemOf(before, 'gym'), { deleted_at: '2027-03-10T09:00:00.000Z' })
    const world = after(before, step)
    expect(itemOf(after(world, undo(world, step)), 'gym').deleted_at).toBeNull()
  })

  test('has nothing to do when the row is already hidden, gone, or cannot be hidden', () => {
    const world = makeWorld()
    const item = [add(world, 'items', { id: 'gym', title: 'Gym' })]
    const there = after(world, item)
    const hidden = after(there, undo(there, item))
    expect(undo(hidden, item)).toEqual([])
    expect(undo(world, item)).toEqual([])
    const area = [add(world, 'areas', { id: 'body', key: 'body', name: 'Body', icon: 'dumbbell' })]
    expect(undo(after(world, area), area)).toEqual([])
  })
})
