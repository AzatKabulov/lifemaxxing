import 'fake-indexeddb/auto'
import { addItem, type Item, type World } from '@lifemaxxxing/core'
import { startedWorld } from '@lifemaxxxing/core/testing'
import { deleteDB, openDB } from 'idb'
import { beforeEach, describe, expect, test } from 'vitest'
import { memoryDisk, openDisk, type Disk, type Step } from './disk.ts'
import type { Found } from './server.ts'

const USER = 'made-up-user'

let world: World
beforeEach(async () => {
  world = startedWorld()
  await deleteDB(`lifemaxxxing-${USER}`)
})

const step = (title: string): Step => ({ id: world.newId(), changes: addItem(world, { title }) })

const found = (title: string, updated_at = '2027-03-10T09:00:00+00:00'): Found => {
  const [change] = addItem(world, { title }) as unknown as [{ row: Item }]
  return { table: 'items', row: { ...change.row, updated_at } }
}

const KINDS: [string, () => Promise<Disk>][] = [
  ['in the browser', () => openDisk(USER)],
  ['in memory', async () => memoryDisk()],
]

describe.each(KINDS)('what is kept %s', (_, open) => {
  test('starts empty, and says that nothing was loaded yet', async () => {
    expect(await (await open()).read()).toEqual({ rows: [], queue: [], marks: null })
  })

  test('keeps steps in the order in which they were made', async () => {
    const disk = await open()
    const steps = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven'].map(step)
    // All at once, the way fast clicks come.
    await Promise.all(steps.map((each) => disk.add(each)))
    expect((await disk.read()).queue).toEqual(steps)
    expect(await disk.next()).toEqual(steps[0])
  })

  test('a saved step leaves the queue, and its rows stay', async () => {
    const disk = await open()
    const [first, second] = [step('one'), step('two')]
    await disk.add(first)
    await disk.add(second)
    await disk.loaded([], {}, 'all')
    const row = found('one')
    await disk.saved(first, [row])
    expect(await disk.read()).toEqual({ rows: [row], queue: [second], marks: {} })
    // Once more is no problem.
    await disk.saved(first, [row])
    expect(await disk.next()).toEqual(second)
  })

  test('newer rows replace older ones', async () => {
    const disk = await open()
    const row = found('one')
    const newer = { ...row, row: { ...row.row, updated_at: '2027-03-10T10:00:00+00:00' } }
    await disk.loaded([row, found('two')], { items: row.row.updated_at }, 'all')
    await disk.loaded([newer], { items: newer.row.updated_at }, 'news')
    const kept = await disk.read()
    expect(kept.rows).toHaveLength(2)
    expect(kept.rows).toContainEqual(newer)
    expect(kept.marks).toEqual({ items: newer.row.updated_at })
  })

  test('rows that were saved are only kept together with all the others', async () => {
    const disk = await open()
    const first = step('one')
    await disk.add(first)
    await disk.saved(first, [found('one')])
    expect(await disk.read()).toEqual({ rows: [], queue: [], marks: null })
  })

  test('news are only worth something on top of everything else', async () => {
    const disk = await open()
    await disk.loaded([found('one')], { items: 'now' }, 'news')
    expect(await disk.read()).toEqual({ rows: [], queue: [], marks: null })
  })

  test('a refused step is set aside, and never sent again', async () => {
    const disk = await open()
    const steps = [step('one'), step('two'), step('three')] as const
    for (const each of steps) await disk.add(each)
    await disk.aside(steps[1], 'It has no title')
    expect((await disk.read()).queue).toEqual([steps[0], steps[2]])
  })

  test('rows of different tables can have the same id', async () => {
    const disk = await open()
    const { row } = found('one')
    const twins: Found[] = [
      { table: 'items', row },
      { table: 'areas', row },
    ]
    await disk.loaded(twins, {}, 'all')
    expect((await disk.read()).rows).toHaveLength(2)
  })

  test('signing out leaves nothing behind', async () => {
    const disk = await open()
    await disk.add(step('one'))
    await disk.loaded([found('two')], { items: 'now' }, 'all')
    await disk.aside(step('three'), 'No')
    await disk.clear()
    expect(await disk.read()).toEqual({ rows: [], queue: [], marks: null })
  })
})

describe('the copy in the browser', () => {
  test('is still there after a reload', async () => {
    const before = await openDisk(USER)
    const [row, waiting] = [found('one'), step('two')]
    await before.loaded([row], { items: row.row.updated_at }, 'all')
    await before.add(waiting)
    before.close()
    expect(await (await openDisk(USER)).read()).toEqual({ rows: [row], queue: [waiting], marks: { items: row.row.updated_at } })
  })

  test('is separate for every person', async () => {
    const mine = await openDisk(USER)
    await mine.add(step('one'))
    const other = await openDisk('someone-else')
    expect((await other.read()).queue).toEqual([])
    other.close()
  })

  test('throws the rows away when their columns changed, but never the queue', async () => {
    const before = await openDisk(USER)
    const waiting = step('two')
    await before.loaded([found('one')], { items: 'now' }, 'all')
    await before.add(waiting)
    before.close()
    // As if an older version of the site had written them.
    const db = await openDB(`lifemaxxxing-${USER}`)
    await db.put('facts', 'columns of last year', 'shape')
    db.close()
    expect(await (await openDisk(USER)).read()).toEqual({ rows: [], queue: [waiting], marks: null })
  })

  test('keeps what was refused, with the reason', async () => {
    const disk = await openDisk(USER)
    const first = step('one')
    await disk.add(first)
    await disk.aside(first, 'It has no title')
    disk.close()
    const db = await openDB(`lifemaxxxing-${USER}`)
    expect(await db.getAll('aside')).toEqual([{ step: first, why: 'It has no title', at: expect.any(String) }])
    // Until the owner signs out.
    await (await openDisk(USER)).clear()
    expect(await db.getAll('aside')).toEqual([])
    db.close()
  })
})

test('a copy that is closed takes nothing any more', async () => {
  const disk = await openDisk(USER)
  disk.close()
  await expect(disk.add(step('one'))).rejects.toMatchObject({ name: 'InvalidStateError' })
})

test('what is kept in memory can go on with what was in the browser', async () => {
  const before = { rows: [found('one')], queue: [step('two')], marks: { items: 'now' } }
  expect(await memoryDisk(before).read()).toEqual(before)
})
