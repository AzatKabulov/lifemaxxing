import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { PGlite } from '@electric-sql/pglite'

const MIGRATIONS = join(import.meta.dirname, '..', 'migrations')

/** The parts of Supabase that our migrations lean on: roles, the user table and "who is asking". */
const SUPABASE = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  grant usage on schema public to anon, authenticated, service_role;

  create schema auth;
  grant usage on schema auth to anon, authenticated, service_role;
  create table auth.users (id uuid primary key default gen_random_uuid(), email text);
  create function auth.uid() returns uuid language sql stable as $$
    select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid
  $$;
`

export type Row = Record<string, unknown>
export type Someone = { sub: string } | 'logged out'

export interface TestDatabase {
  /** Runs SQL as the database admin, past every access rule. */
  admin: (sql: string, values?: unknown[]) => Promise<Row[]>
  /** Runs SQL the way the website does: as a signed-in person or logged out. */
  as: (who: Someone, sql: string, values?: unknown[]) => Promise<Row[]>
  /** The same, but nothing of it stays: only to see what the database says. */
  tryAs: (who: Someone, sql: string, values?: unknown[]) => Promise<Row[]>
}

export async function openDatabase(): Promise<TestDatabase> {
  const db = new PGlite()
  await db.exec(SUPABASE)
  for (const file of readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).toSorted()) {
    await db.exec(readFileSync(join(MIGRATIONS, file), 'utf8'))
  }
  const run = (who: Someone, sql: string, values: unknown[] | undefined, keep: boolean) =>
    db.transaction(async (tx) => {
      const role = who === 'logged out' ? 'anon' : 'authenticated'
      const claims = who === 'logged out' ? '' : JSON.stringify({ sub: who.sub, role })
      await tx.query(`select set_config('request.jwt.claims', $1, true)`, [claims])
      await tx.exec(`set local role ${role}`)
      const { rows } = await tx.query<Row>(sql, values)
      if (!keep) await tx.rollback()
      return rows
    })
  return {
    admin: async (sql, values) => (await db.query<Row>(sql, values)).rows,
    as: (who, sql, values) => run(who, sql, values, true),
    tryAs: (who, sql, values) => run(who, sql, values, false),
  }
}
