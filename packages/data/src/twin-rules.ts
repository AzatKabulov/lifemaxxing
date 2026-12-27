import type { Table } from '@lifemaxxing/core'
import { z } from 'zod'

// What the database accepts, written down a second time, so that tests in the browser notice what it would refuse.
// supabase/tests/twin.test.ts tries out every column on both and compares the answers.

const id = z.guid()
const moment = z.iso.datetime()
const day = z.iso.date()
const minute = z.int().min(0).max(1439)
const length = z.int().min(1).max(1440)
const number = z.number()
const yes = z.boolean()
const object = z.record(z.string(), z.unknown())

/** Counted the way the database counts: a smiley is one letter. */
const text = (most: number, least = 0) =>
  z.string().refine((value) => {
    const letters = Array.from(value).length
    return letters >= least && letters <= most && !value.includes('\0')
  })

const own = { id, user_id: id, created_at: moment }
const removable = { deleted_at: moment.nullable() }

export const SHAPES: Record<Table, z.ZodType> = {
  profiles: z.object({
    ...own,
    name: text(80),
    timezone: text(64),
    day_start: z.int().min(0).max(720),
    evening_at: minute,
    week_start: z.int().min(1).max(7),
    color: z.enum(['phthalo', 'midnight', 'violet', 'red', 'orange', 'gold', 'graphite']),
    sound: yes,
    less_motion: yes,
    clock_24h: yes,
    ai_on: yes,
    ai_may_read_notes: yes,
  }),
  areas: z.object({ ...own, key: text(40, 1), name: text(40, 1), icon: text(40), sort: number }),
  metrics: z.object({ ...own, key: text(80, 1), name: text(120, 1), unit: text(20), adds: z.enum(['sum', 'last', 'check']) }),
  metric_targets: z
    .object({ ...own, metric_id: id, from_day: day, value: number.min(0), value_to: number.nullable() })
    .refine(({ value, value_to }) => value_to === null || value_to >= value),
  logs: z.object({
    ...own,
    ...removable,
    metric_id: id,
    day,
    at: moment,
    value: number.min(-1_000_000).max(1_000_000),
    meta: object,
    source: z.enum(['tap', 'text', 'check_in', 'timer', 'item', 'ai']),
    source_id: id.nullable(),
  }),
  projects: z.object({
    ...own,
    ...removable,
    name: text(120, 1),
    icon: text(40),
    area_id: id.nullable(),
    status: z.enum(['active', 'paused', 'done']),
    sort: number,
  }),
  habits: z.object({
    ...own,
    ...removable,
    name: text(120, 1),
    icon: text(40),
    area_id: id.nullable(),
    metric_id: id,
    kind: z.enum(['build', 'quit']),
    card: z.enum(['sleep', 'food', 'move', 'supplements', 'people', 'calm']).nullable(),
    weekdays: z.array(z.int().min(1).max(7)).min(1).nullable(),
    times_per_week: z.int().min(1).max(7).nullable(),
    at_min: minute.nullable(),
    amount: number.positive().nullable(),
    dose: text(60).nullable(),
    look: object,
    start_day: day,
    end_day: day.nullable(),
    sort: number,
  }),
  items: z.object({
    ...own,
    ...removable,
    title: text(300, 1),
    note: text(20_000),
    area_id: id.nullable(),
    project_id: id.nullable(),
    habit_id: id.nullable(),
    metric_id: id.nullable(),
    amount: number.positive().nullable(),
    parent_id: id.nullable(),
    day: day.nullable(),
    start_min: minute.nullable(),
    length_min: length.nullable(),
    timing: z.enum(['fixed', 'flexible', 'anytime']),
    window_from: minute.nullable(),
    window_to: minute.nullable(),
    due_day: day.nullable(),
    snoozed_until: day.nullable(),
    repeat: object.nullable(),
    sort: number,
    status: z.enum(['open', 'done', 'dropped']),
    done_at: moment.nullable(),
  }),
  item_days: z.object({
    ...own,
    item_id: id,
    day,
    status: z.enum(['open', 'done', 'skipped']),
    moved_to: day.nullable(),
    start_min: minute.nullable(),
    length_min: length.nullable(),
    done_at: moment.nullable(),
  }),
  days: z.object({
    ...own,
    day,
    top3: z.array(id).max(3),
    good_thing: text(2000),
    journal: text(50_000),
    morning_at: moment.nullable(),
    morning_skipped: yes,
    evening_at: moment.nullable(),
    evening_skipped: yes,
    score: z.int().min(0).max(100).nullable(),
    facts: object.nullable(),
    sealed_at: moment.nullable(),
  }),
  cards: z.object({ ...own, key: text(40, 1), visible: yes, sort: number, size: z.enum(['small', 'wide']), settings: object }),
  notes: z.object({
    ...own,
    ...removable,
    title: text(300),
    body: object,
    plain: text(200_000),
    pinned: yes,
    day: day.nullable(),
    edited_at: moment,
  }),
  focus_presets: z.object({
    ...own,
    ...removable,
    name: text(40),
    work_min: z.int().min(1).max(600),
    break_min: z.int().min(0).max(240),
    sort: number,
  }),
  focus_sessions: z
    .object({
      ...own,
      ...removable,
      item_id: id.nullable(),
      work_min: z.int().min(1).max(600),
      break_min: z.int().min(0).max(240),
      started_at: moment,
      ends_at: moment,
      paused_at: moment.nullable(),
      stopped_at: moment.nullable(),
    })
    .refine(({ started_at, ends_at }) => Date.parse(ends_at) > Date.parse(started_at)),
  client_errors: z.object({
    ...own,
    at: moment,
    message: text(2000),
    stack: text(8000),
    place: text(300),
    version: text(60),
  }),
}

/** Columns that have to point to a row that is there. */
export const LINKS: Partial<Record<Table, Record<string, Table>>> = {
  metric_targets: { metric_id: 'metrics' },
  logs: { metric_id: 'metrics' },
  projects: { area_id: 'areas' },
  habits: { area_id: 'areas', metric_id: 'metrics' },
  items: { area_id: 'areas', project_id: 'projects', habit_id: 'habits', metric_id: 'metrics', parent_id: 'items' },
  item_days: { item_id: 'items' },
  focus_sessions: { item_id: 'items' },
}

/** What one person can have only once. */
export const ONCE: Partial<Record<Table, readonly string[]>> = {
  profiles: ['user_id'],
  areas: ['key'],
  metrics: ['key'],
  metric_targets: ['metric_id', 'from_day'],
  item_days: ['item_id', 'day'],
  days: ['day'],
  cards: ['key'],
}
