import type { Row, Someone, TestDatabase } from './database.ts'

// Supabase's web interface to the tables (PostgREST), as far as our app uses it, on top of the test database.
// So a test can use the real client of the app, the real migration and the real access rules together.

const name = (column: string) => `"${column.replaceAll('"', '""')}"`
const SIGNS: Record<string, string> = { eq: '=', gt: '>', gte: '>=' }

/** Turns filters into SQL. The values go into `values`, never into the text. */
class Filters {
  readonly values: unknown[] = []

  value(value: unknown): string {
    this.values.push(value)
    return `$${this.values.length}`
  }

  one(column: string, filter: string): string {
    const [, sign = '', value = ''] = /^(\w+)\.(.*)$/s.exec(filter) ?? []
    if (sign === 'in') return `${name(column)}::text = any(${this.value(value.slice(1, -1).split(','))})`
    if (!SIGNS[sign]) throw new SyntaxError(`failed to parse filter (${filter})`)
    return `${name(column)} ${SIGNS[sign]} ${this.value(value)}`
  }

  /** `a.gt."1",and(a.eq."1",b.gt."2")` */
  tree(text: string, word: 'or' | 'and'): string {
    const parts = text.match(/and\((?:"[^"]*"|[^()"])*\)|\w+\.\w+\."[^"]*"/g) ?? []
    if (parts.join(',') !== text) throw new SyntaxError(`failed to parse logic tree (${text})`)
    const terms = parts.map((part) => {
      if (part.startsWith('and(')) return this.tree(part.slice(4, -1), 'and')
      const [, column = '', sign = '', value = ''] = /^(\w+)\.(\w+)\."([^"]*)"$/.exec(part) ?? []
      return this.one(column, `${sign}.${value}`)
    })
    return `(${terms.join(` ${word} `)})`
  }
}

const answer = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(typeof body === 'string' ? body : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  })

const statusOf = (code: string, who: Someone) => {
  if (code === '42501') return who === 'logged out' ? 401 : 403
  if (code === '42P01') return 404
  return /^2350[35]$/.test(code) ? 409 : 400
}

interface Options {
  /** No answer has more rows than this, whatever the app asks for. */
  mostRows?: number
  /** Says what the database would say, but keeps nothing. */
  onlyTry?: boolean
}

/** A `fetch` that answers like Supabase does for this person. */
export function restOf(db: TestDatabase, who: Someone, { mostRows = 1000, onlyTry = false }: Options = {}): typeof fetch {
  const run = onlyTry ? db.tryAs : db.as
  const types = new Map<string, Promise<Map<string, string>>>()
  const typesOf = async (table: string) => {
    const rows = await db.admin(
      `select attname as name, format_type(atttypid, atttypmod) as type from pg_attribute
       where attrelid = $1::regclass and attnum > 0 and not attisdropped`,
      [`public.${name(table)}`],
    )
    return new Map(rows.map((row) => [row.name as string, row.type as string]))
  }

  return async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input)
    const method = init?.method ?? 'GET'
    const table = url.pathname.replace('/rest/v1/', '')
    const to = `public.${name(table)}`
    const prefer = new Headers(init?.headers).get('prefer') ?? ''
    const filters = new Filters()
    try {
      const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as Row | Row[]) : null
      if (!types.has(table)) types.set(table, typesOf(table))
      const columnTypes = await types.get(table)!
      const columnsOf = (columns: string[]) => {
        const unknown = columns.find((column) => !columnTypes.has(column))
        if (unknown) throw Object.assign(new Error(`Could not find the '${unknown}' column of '${table}'`), { code: 'PGRST204' })
        return { list: columns.map(name).join(', '), typed: columns.map((column) => `${name(column)} ${columnTypes.get(column)}`).join(', ') }
      }

      let sql = ''
      if (method === 'POST') {
        const { list, typed } = columnsOf((url.searchParams.get('columns') ?? '').split(',').map((column) => column.slice(1, -1)))
        sql = `insert into ${to} (${list}) select ${list} from json_to_recordset(${filters.value(JSON.stringify(body))}::json) as body(${typed})`
        if (prefer.includes('resolution=ignore-duplicates')) sql += ' on conflict (id) do nothing'
      } else if (method === 'PATCH') {
        const columns = Object.keys(body ?? {})
        const { typed } = columnsOf(columns)
        const json = filters.value(JSON.stringify([body]))
        sql = `update ${to} set ${columns.map((column) => `${name(column)} = body.${name(column)}`).join(', ')}
               from json_to_recordset(${json}::json) as body(${typed})`
      }

      const where = [...url.searchParams]
        .filter(([key]) => !['select', 'order', 'limit', 'columns'].includes(key))
        .map(([key, value]) =>
          key === 'or' ? filters.tree(value.slice(1, -1), 'or') : filters.one(key, value).replace(/^/, method === 'PATCH' ? `${to}.` : ''),
        )
      const filter = where.length > 0 ? ` where ${where.join(' and ')}` : ''

      if (method === 'GET') {
        const order = (url.searchParams.get('order') ?? 'id.asc').split(',').map((part) => part.replace('.', ' '))
        const limit = Math.min(mostRows, Number(url.searchParams.get('limit') ?? mostRows))
        const page = `select * from ${to}${filter} order by ${order.join(', ')} limit ${limit}`
        const [found] = await run(
          who,
          `select coalesce(json_agg(page), '[]')::text as body, count(*)::int as here, (select count(*)::int from ${to}${filter}) as all
           from (${page}) page`,
          filters.values,
        )
        const { body: text, here, all } = found as { body: string; here: number; all: number }
        const range = here > 0 ? `0-${here - 1}` : '*'
        return answer(here < all ? 206 : 200, text, { 'Content-Range': `${range}/${prefer.includes('count=exact') ? all : '*'}` })
      }

      const [found] = await run(
        who,
        `with changed as (${sql}${filter} returning ${to}.*) select coalesce(json_agg(changed), '[]')::text as body from changed`,
        filters.values,
      )
      return answer(method === 'POST' ? 201 : 200, prefer.includes('return=representation') ? found!.body : '')
    } catch (error) {
      if (error instanceof SyntaxError) return answer(400, { code: 'PGRST100', message: error.message, details: null, hint: null })
      const { code = 'XX000', message } = error as { code?: string; message: string }
      return answer(statusOf(code, who), { code, message, details: null, hint: null })
    }
  }
}
