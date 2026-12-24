import { beforeAll, expect, test } from 'vitest'
import { openDatabase, type TestDatabase } from './database.ts'

let db: TestDatabase
beforeAll(async () => {
  db = await openDatabase()
}, 30_000)

const signUp = (email: string) => db.admin('insert into auth.users (email) values ($1) returning email', [email])

test('the first person gets the account and everyone after that is refused', async () => {
  expect(await signUp('owner@example.com')).toEqual([{ email: 'owner@example.com' }])
  await expect(signUp('stranger@example.com')).rejects.toThrow(/already has its owner/)
  await expect(
    db.admin(`insert into auth.users (email) values ('one@example.com'), ('two@example.com')`),
  ).rejects.toThrow(/already has its owner/)
  expect(await db.admin('select count(*)::int as people from auth.users')).toEqual([{ people: 1 }])
})
