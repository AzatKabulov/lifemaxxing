import { addItem, changeItem, findMetric, finishItem, firstStart, logMetric, type Change, type Item, type World } from '@lifemaxxxing/core'
import { after, makeWorld, startedWorld } from '@lifemaxxxing/core/testing'
import { describe, expect, test } from 'vitest'
import { NoAnswer, NOT_THERE, Refused } from './server.ts'
import { makeTwin } from './twin.ts'

const LAPTOP = { timezone: 'UTC', color: 'phthalo', sound: true, less_motion: false } as const

/** A twin that already had its first start, and the world that belongs to it. */
async function started(options: Omit<Parameters<typeof makeTwin>[0], 'userId'> = {}) {
  const world = startedWorld()
  const twin = makeTwin({ userId: world.userId, now: () => world.now, ...options })
  await twin.save(firstStart(makeWorld(), LAPTOP))
  return { twin, world }
}

const gym = (world: World) => addItem(world, { title: 'Gym', day: '2027-03-10', start_min: 18 * 60 })
const itemOf = (changes: Change[]) => (changes[0] as unknown as { row: Item }).row

const refusal = async (saving: Promise<unknown>) => {
  const error = await saving.then(
    () => null,
    (reason: unknown) => reason,
  )
  return error instanceof Refused ? error.code : error
}

describe('the twin of the server', () => {
  test('gives back what was saved, with a time of its own', async () => {
    const { twin, world } = await started()
    const changes = gym(world)
    const [saved] = await twin.save(changes)
    expect(saved).toEqual({ table: 'items', row: { ...itemOf(changes), updated_at: expect.stringMatching(/^2027-03-10T09:00:00.*\+00:00$/) } })
    const items = (await twin.load({})).filter(({ table }) => table === 'items')
    expect(items).toEqual([saved])
  })

  test('its time always moves on, even when the clock stands still', async () => {
    const { twin, world } = await started()
    const [first] = await twin.save(gym(world))
    const times = [first!.row.updated_at]
    while (times.length < 1200) {
      const [saved] = await twin.save([{ op: 'set', table: 'items', id: first!.row.id, before: {}, after: { sort: times.length } }])
      times.push(saved!.row.updated_at)
    }
    expect(times).toEqual(times.toSorted())
    expect(new Set(times).size).toBe(1200)
  })

  test('loads only what changed since then', async () => {
    let now = new Date('2027-03-10T09:00:00Z')
    const { twin, world } = await started({ now: () => now })
    now = new Date('2027-03-10T10:00:00Z')
    const [saved] = await twin.save(gym(world))
    const since = '2027-03-10T09:59:00.000Z'
    expect(await twin.load({ items: since, metrics: since })).not.toContainEqual(expect.objectContaining({ table: 'metrics' }))
    expect((await twin.load({ items: since })).filter(({ table }) => table === 'items')).toEqual([saved])
    expect((await twin.load({ items: '2027-03-10T10:00:01.000Z' })).filter(({ table }) => table === 'items')).toEqual([])
  })

  test('adding twice does no harm: the row that is there stays', async () => {
    const { twin, world } = await started()
    const changes = gym(world)
    await twin.save(changes)
    const { id } = itemOf(changes)
    await twin.save(changeItem(after(world, changes), { id, title: 'Swim' }))
    const [again] = await twin.save(changes)
    expect(again!.row).toMatchObject({ id, title: 'Swim' })
  })

  test('changes only the given fields', async () => {
    const { twin, world } = await started()
    const changes = gym(world)
    await twin.save(changes)
    const { id } = itemOf(changes)
    const [renamed] = await twin.save(changeItem(after(world, changes), { id, title: 'Swim' }))
    expect(renamed!.row).toMatchObject({ title: 'Swim', start_min: 18 * 60 })
    const done = await twin.save(finishItem(after(world, changes), { id }))
    expect(done[0]!.row).toMatchObject({ title: 'Swim', status: 'done' })
  })

  test('refuses what cannot be right', async () => {
    const { twin, world } = await started()
    const changes = gym(world)
    expect(await refusal(twin.save(finishItem(after(world, changes), { id: itemOf(changes).id })))).toBe(NOT_THERE)

    const wrong = (row: Partial<Item>): Change[] => [{ op: 'add', table: 'items', row: { ...itemOf(changes), ...row } }]
    expect(await refusal(twin.save(wrong({ title: '' })))).toBe('23514')
    expect(await refusal(twin.save(wrong({ start_min: 1440 })))).toBe('23514')
    expect(await refusal(twin.save(wrong({ metric_id: itemOf(changes).id })))).toBe('23503')
    expect(await refusal(twin.save(wrong({ user_id: itemOf(changes).id })))).toBe('42501')
    expect((await twin.load({})).some(({ table }) => table === 'items')).toBe(false)
  })

  test('without a connection nothing gets through', async () => {
    let online = true
    const { twin, world } = await started({ isOnline: () => online })
    online = false
    await expect(twin.save(gym(world))).rejects.toThrow(new NoAnswer('Failed to fetch'))
    await expect(twin.load({})).rejects.toThrow(new NoAnswer('Failed to fetch'))
    online = true
    expect((await twin.load({})).some(({ table }) => table === 'items')).toBe(false)
  })

  test('keeps its rows where it is told, so they are still there after a reload', async () => {
    const kept = new Map<string, string>()
    const keep = { getItem: (name: string) => kept.get(name) ?? null, setItem: (name: string, text: string) => void kept.set(name, text) }
    const { twin, world } = await started({ keep })
    await twin.save(logMetric(world, { metric: 'water_ml', value: 250 }))
    const again = makeTwin({ userId: world.userId, keep })
    expect(await again.load({})).toEqual(await twin.load({}))
    expect(findMetric(world.rows, 'water_ml')).toBeDefined()
    expect((await again.load({})).filter(({ table }) => table === 'logs')).toHaveLength(1)
  })
})
