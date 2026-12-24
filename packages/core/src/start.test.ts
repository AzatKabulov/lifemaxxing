import { describe, expect, test } from 'vitest'
import { apply } from './changes.ts'
import { AREAS, findMetric, firstStart, METRICS } from './start.ts'
import { makeWorld } from './testing.ts'

const LAPTOP = { timezone: 'Asia/Tokyo', color: 'gold', sound: false, less_motion: true } as const

describe('the first start', () => {
  test('makes the profile, 8 areas, 9 metrics, the start goals and the cards', () => {
    const rows = apply(makeWorld().rows, firstStart(makeWorld(), LAPTOP))
    expect(rows.profiles.size).toBe(1)
    expect([...rows.areas.values()].map(({ name }) => name)).toEqual([
      'Body',
      'Mind',
      'Money',
      'Love',
      'Family & home',
      'Work',
      'Growth',
      'Joy',
    ])
    expect(rows.metrics.size).toBe(9)
    expect(rows.cards.size).toBeGreaterThan(0)
  })

  test('keeps the color, sound and timezone this laptop already has', () => {
    const rows = apply(makeWorld().rows, firstStart(makeWorld(), LAPTOP))
    expect([...rows.profiles.values()][0]).toMatchObject({ ...LAPTOP, day_start: 240, evening_at: 1260, week_start: 1 })
  })

  test('sets the goals of the design, also for days before the first visit', () => {
    const { metrics, metric_targets } = apply(makeWorld().rows, firstStart(makeWorld(), LAPTOP))
    const goals = [...metric_targets.values()].map(({ metric_id, from_day, value, value_to }) => [
      metrics.get(metric_id)?.key,
      from_day <= '2026-01-01',
      value,
      value_to,
    ])
    expect(goals).toEqual([
      ['water_ml', true, 1500, null],
      ['sleep_min', true, 420, 540],
      ['steps', true, 8000, null],
      ['pages', true, 20, null],
    ])
  })

  test('done again it adds nothing, and later only what is new', () => {
    const world = makeWorld()
    const rows = apply(world.rows, firstStart(world, LAPTOP))
    expect(firstStart({ ...world, rows }, LAPTOP)).toEqual([])
    const areas = new Map([...rows.areas].slice(1))
    expect(firstStart({ ...world, rows: { ...rows, areas } }, LAPTOP)).toMatchObject([{ op: 'add', row: { key: 'body' } }])
  })

  test('a second device makes the same ids, so nothing is there twice', () => {
    const one = firstStart(makeWorld({ now: '2027-03-10T09:00:00Z' }), LAPTOP)
    const other = firstStart(makeWorld({ now: '2027-06-01T12:00:00Z' }), LAPTOP)
    const rows = apply(apply(makeWorld().rows, one), other)
    expect(rows).toEqual(apply(makeWorld().rows, one))
    expect(new Set(one.map((change) => change.op === 'add' && change.row.id)).size).toBe(one.length)
  })
})

test('a metric is found by its key', () => {
  const world = makeWorld()
  const rows = apply(world.rows, firstStart(world, LAPTOP))
  expect(findMetric(rows, 'water_ml')).toMatchObject({ name: METRICS.water_ml.name, unit: 'ml', adds: 'sum' })
  expect(findMetric(world.rows, 'water_ml')).toBeUndefined()
})

test('every area has its own icon, because color alone says nothing', () => {
  expect(new Set(AREAS.map(({ icon }) => icon)).size).toBe(AREAS.length)
})
