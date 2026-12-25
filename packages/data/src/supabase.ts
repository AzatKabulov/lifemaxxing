import { BLANK, TABLES, type Row, type Table } from '@lifemaxxing/core'
import type { SupabaseClient } from '@supabase/supabase-js'
import { NoAnswer, NOT_THERE, Refused, type Found, type Server } from './server.ts'

const PAGE = 1000
/** For reading rows by their ids. More of them would make the address too long. */
const IDS = 100
const LONGEST_WAIT = 10_000

/** What went wrong on the laptop is only written by the app, never read. */
export const LOADED = TABLES.filter((table) => table !== 'client_errors')

interface Answer {
  data: unknown
  error: { code?: string; message: string } | null
  status: number
}

/** The database itself says no: a wrong value, a missing link, or a row of someone else. */
const SAYS_NO = /^(?:22|23|42501$|P0001$)/

/** The question itself was wrong. Too slow, too many and not signed in (any more) are not about the question. */
const isMistake = (status: number) => status >= 400 && status < 500 && ![401, 408, 429].includes(status)

/**
 * The rows of an answer. Only a clear "no" from the database is final. Everything else can get better by itself:
 * the connection, a login that is renewed, a hotel wifi that answers instead of the server, a database that is
 * a little older than the site.
 */
function rowsOf(table: Table, { data, error, status }: Answer): Found[] {
  // Without a login everything is forbidden. That says nothing about this change.
  if (error?.code && SAYS_NO.test(error.code) && status !== 401) throw new Refused(error.code, `${table}: ${error.message}`)
  if (error || !Array.isArray(data)) {
    throw new (isMistake(status) ? Error : NoAnswer)(`${table}: ${error?.message ?? 'no rows'} (${status})`)
  }
  return data.map((row: object) => ({ table, row: received(table, row) }))
}

const isMoment = (name: string) => name === 'at' || (name.endsWith('_at') && name !== 'updated_at')

/** A row as the app wants it: complete, and with moments in the form of `Moment`. */
function received(table: Table, raw: object): Row {
  const row = Object.entries({ ...BLANK[table], ...raw }).map(([name, value]) => [
    name,
    typeof value === 'string' && value !== '' && isMoment(name) ? new Date(value).toISOString() : value,
  ])
  return Object.fromEntries(row) as Row
}

/** The server decides about `updated_at`. */
const sent = (row: Row) => Object.fromEntries(Object.entries(row).filter(([name]) => name !== 'updated_at'))

/** Gives up when an answer takes too long, also when it stops halfway. */
async function inTime<T>(ask: (signal: AbortSignal) => PromiseLike<T>): Promise<T> {
  const stop = new AbortController()
  const timer = setTimeout(() => stop.abort(), LONGEST_WAIT)
  const late = new Promise<never>((_, reject) => {
    stop.signal.addEventListener('abort', () => reject(new NoAnswer('It took too long')))
  })
  try {
    return await Promise.race([ask(stop.signal), late])
  } finally {
    clearTimeout(timer)
  }
}

/** The real server. The access rules of the database keep every row private, whatever is asked here. */
export function supabaseServer(client: SupabaseClient): Server {
  /** Always the oldest change first, so a row that changes in the meantime moves to the end and is not missed. */
  async function loadTable(table: Table, since: string | undefined): Promise<Found[]> {
    const found: Found[] = []
    for (;;) {
      const last = found.at(-1)?.row
      const answer = await inTime((signal) => {
        let ask = client.from(table).select('*', { count: 'exact' })
        if (since) ask = ask.gte('updated_at', since)
        if (last) ask = ask.or(`updated_at.gt."${last.updated_at}",and(updated_at.eq."${last.updated_at}",id.gt."${last.id}")`)
        return ask.order('updated_at').order('id').limit(PAGE).retry(false).abortSignal(signal)
      })
      const page = rowsOf(table, answer)
      found.push(...page)
      if (page.length === 0 || page.length === answer.count) return found
    }
  }

  async function insert(table: Table, rows: Row[]): Promise<Found[]> {
    const found = rowsOf(
      table,
      await inTime((signal) =>
        client.from(table).upsert(rows.map(sent), { ignoreDuplicates: true }).select().abortSignal(signal),
      ),
    )
    // Rows that were there already are left out of the answer, so ask for them.
    const there = new Set(found.map(({ row }) => row.id))
    const missing = rows.map(({ id }) => id).filter((id) => !there.has(id))
    for (let from = 0; from < missing.length; from += IDS) {
      const ids = missing.slice(from, from + IDS)
      const old = rowsOf(
        table,
        await inTime((signal) => client.from(table).select('*').in('id', ids).retry(false).abortSignal(signal)),
      )
      if (old.length < ids.length) throw new Refused(NOT_THERE, `${table}: this id is taken`)
      found.push(...old)
    }
    return found
  }

  async function update(table: Table, id: string, fields: object): Promise<Found> {
    const [found] = rowsOf(
      table,
      await inTime((signal) => client.from(table).update(fields).eq('id', id).select().abortSignal(signal)),
    )
    if (!found) throw new Refused(NOT_THERE, `${table}: this row is not there`)
    return found
  }

  return {
    async load(since) {
      const tables = await Promise.all(LOADED.map((table) => loadTable(table, since[table])))
      return tables.flat()
    },

    async save(changes) {
      // First the new rows, table by table in the order of the step, because rows can point to each other.
      // Then the changes, one for each row. They don't depend on each other, so they go at the same time.
      const added = new Map<Table, Row[]>()
      const changed = new Map<string, { table: Table; id: string; fields: object }>()
      for (const change of changes) {
        const { table } = change
        if (change.op === 'add') added.set(table, [...(added.get(table) ?? []), change.row])
        else changed.set(change.id, { table, id: change.id, fields: { ...changed.get(change.id)?.fields, ...change.after } })
      }
      const found: Found[] = []
      for (const [table, rows] of added) found.push(...(await insert(table, rows)))
      found.push(...(await Promise.all([...changed.values()].map(({ table, id, fields }) => update(table, id, fields)))))
      return found
    },
  }
}
