import { beforeAll, expect, test } from 'vitest'
import { openDatabase, type TestDatabase } from './database.ts'

const owner = { sub: '00000000-0000-4000-8000-000000000001' }

let db: TestDatabase
beforeAll(async () => {
  db = await openDatabase()
  await db.admin('insert into auth.users (id) values ($1)', [owner.sub])
}, 30_000)

test('a day exists only once', async () => {
  await db.as(owner, `insert into public.days (day) values ('2027-03-10')`)
  await expect(db.as(owner, `insert into public.days (day) values ('2027-03-10')`)).rejects.toThrow(/unique/)
})

test('a day holds three big things at most', async () => {
  await expect(
    db.as(
      owner,
      `insert into public.days (day, top3) values ('2027-03-11', array_fill(gen_random_uuid(), array[4]))`,
    ),
  ).rejects.toThrow(/check constraint/)
})

test('a score stays between 0 and 100', async () => {
  await expect(db.as(owner, `insert into public.days (day, score) values ('2027-03-12', 101)`)).rejects.toThrow(
    /check constraint/,
  )
})

test('a note can be empty or very long, and it begins unpinned and without a day', async () => {
  const [note] = await db.as(owner, `insert into public.notes default values returning title, body, plain, pinned, day, deleted_at`)
  expect(note).toEqual({ title: '', body: {}, plain: '', pinned: false, day: null, deleted_at: null })
  const long = JSON.stringify({ text: 'word '.repeat(500_000) })
  expect(await db.as(owner, `insert into public.notes (body) values ($1) returning pinned`, [long])).toHaveLength(1)
})

test('the text of a note is an object', async () => {
  await expect(db.as(owner, `insert into public.notes (body) values ('[]')`)).rejects.toThrow(/check constraint/)
})

test('only the seven colors are accepted', async () => {
  await expect(db.as(owner, `insert into public.profiles (color) values ('pink')`)).rejects.toThrow(/check constraint/)
})

test('a new profile gets the start values from the design', async () => {
  const [profile] = await db.as(
    owner,
    `insert into public.profiles default values
     returning color, day_start, evening_at, week_start, sound, less_motion, clock_24h, ai_on, ai_may_read_notes`,
  )
  expect(profile).toEqual({
    color: 'phthalo',
    day_start: 240,
    evening_at: 1260,
    week_start: 1,
    sound: true,
    less_motion: false,
    clock_24h: true,
    ai_on: false,
    ai_may_read_notes: false,
  })
})

const round = (values: string) =>
  db.as(owner, `insert into public.focus_sessions (started_at, ends_at, work_min, break_min) values (${values}) returning paused_at, stopped_at`)

test('a round of focus ends after it began, and its lengths make sense', async () => {
  expect(await round(`'2027-03-10T08:00Z', '2027-03-10T08:25Z', 25, 5`)).toEqual([{ paused_at: null, stopped_at: null }])
  await expect(round(`'2027-03-10T08:00Z', '2027-03-10T08:00Z', 25, 5`)).rejects.toThrow(/check constraint/)
  await expect(round(`'2027-03-10T08:00Z', '2027-03-10T08:25Z', 0, 5`)).rejects.toThrow(/check constraint/)
  await expect(round(`'2027-03-10T08:00Z', '2027-03-10T08:25Z', 25, 241`)).rejects.toThrow(/check constraint/)
})

test('a round stays when its task is gone for good', async () => {
  const [item] = await db.as(owner, `insert into public.items (title) values ('A task') returning id`)
  await db.as(owner, `insert into public.focus_sessions (item_id, started_at, ends_at) values ($1, now(), now() + interval '25 minutes')`, [item!.id])
  await db.admin('delete from public.items where id = $1', [item!.id])
  expect(await db.admin('select item_id from public.focus_sessions where item_id = $1', [item!.id])).toEqual([])
  expect(await db.admin(`select count(*)::int as rounds from public.focus_sessions where item_id is null and work_min = 25`)).toEqual([{ rounds: 2 }])
})
