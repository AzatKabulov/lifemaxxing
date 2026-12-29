import { rowId, TABLES, type Change, type Row, type Table } from '@lifemaxxxing/core'
import { NoAnswer, NOT_THERE, Refused, type Found, type Server } from './server.ts'
import { LINKS, ONCE, SHAPES } from './twin-rules.ts'

type AnyRow = Row & Record<string, unknown>

/** Where the twin keeps its rows, like `localStorage`. */
export type Keep = Pick<Storage, 'getItem' | 'setItem'>

interface TwinOptions {
  /** Who is signed in. */
  userId: string
  now?: () => Date
  isOnline?: () => boolean
  keep?: Keep
}

/** Everything the twin knows, as it lies in its `keep` under the name "twin". */
export interface TwinRows {
  /** The time of the last change, in millionths of a second. */
  clock: number
  rows: Partial<Record<Table, Row[]>>
}

const inMemory = (): Keep => {
  const kept = new Map<string, string>()
  return { getItem: (name) => kept.get(name) ?? null, setItem: (name, text) => void kept.set(name, text) }
}

/** A moment the way the database writes it: "2027-03-10T09:00:00.000001+00:00", without zeros at the end. */
const written = (clock: number): string => {
  const [start, thousandths] = new Date(Math.floor(clock / 1000)).toISOString().slice(0, -1).split('.') as [string, string]
  const rest = `${thousandths}${String(clock % 1000).padStart(3, '0')}`.replace(/0+$/, '')
  return `${start}${rest && `.${rest}`}+00:00`
}

/**
 * A made-up server for the tests and for the demo. It answers like the real one, refuses what the database refuses,
 * and can lose its connection. It is not part of the real site.
 */
export function makeTwin({ userId, now = () => new Date(), isOnline = () => true, keep = inMemory() }: TwinOptions): Server {
  // Read again for every call, because a second tab has a twin of its own with the same rows.
  const open = (): TwinRows => JSON.parse(keep.getItem('twin') ?? '{"clock":0,"rows":{}}') as TwinRows
  const close = (twin: TwinRows) => keep.setItem('twin', JSON.stringify(twin))

  const connect = async () => {
    await Promise.resolve()
    if (!isOnline()) throw new NoAnswer('Failed to fetch')
  }

  const check = ({ rows }: TwinRows, table: Table, row: AnyRow) => {
    if (row.user_id !== userId) throw new Refused('42501', `This row of ${table} belongs to someone else`)
    const { error } = SHAPES[table].safeParse(row)
    if (error) throw new Refused('23514', `${table}: ${error.issues.map(({ path, message }) => `${path.join('.')} ${message}`).join(', ')}`)
    for (const [column, target] of Object.entries(LINKS[table] ?? {})) {
      const id = row[column]
      if (id !== null && !rows[target]?.some((other) => other.id === id)) throw new Refused('23503', `${table}: no such ${column}`)
    }
    const once = ONCE[table]
    if (once && (rows[table] as AnyRow[] | undefined)?.some((other) => other.id !== row.id && once.every((name) => other[name] === row[name]))) {
      throw new Refused('23505', `${table}: there is one already`)
    }
  }

  return {
    async load(since) {
      await connect()
      const { rows } = open()
      return TABLES.flatMap((table) => {
        const from = Date.parse(since[table] ?? '') || 0
        return (rows[table] ?? [])
          .filter((row) => Date.parse(row.updated_at) >= from)
          .toSorted((a, b) => (a.updated_at < b.updated_at ? -1 : 1))
          .map((row): Found => ({ table, row }))
      })
    },

    async save(changes) {
      await connect()
      const twin = open()
      twin.clock = Math.max(now().getTime() * 1000, twin.clock + 1)
      const saveOne = (change: Change): Found => {
        const { table } = change
        const rows = (twin.rows[table] ??= []) as AnyRow[]
        const at = rows.findIndex(({ id }) => id === rowId(change))
        const old = rows[at]
        if (change.op === 'add' && old) return { table, row: old }
        if (change.op === 'set' && !old) throw new Refused(NOT_THERE, `${table}: this row is not there`)
        const row = { ...old, ...(change.op === 'add' ? change.row : change.after), updated_at: written(twin.clock) } as AnyRow
        check(twin, table, row)
        rows[at < 0 ? rows.length : at] = row
        return { table, row }
      }
      try {
        const saved = changes.map(saveOne)
        return JSON.parse(JSON.stringify(saved)) as Found[]
      } finally {
        // Like the real one, it keeps what was fine before a refusal.
        close(twin)
      }
    },
  }
}
