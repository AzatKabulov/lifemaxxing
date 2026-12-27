import { AuthClient } from '@supabase/auth-js'
import { PostgrestClient } from '@supabase/postgrest-js'
import type { SupabaseClient } from '@supabase/supabase-js'

/** Under this name the library keeps the login in `localStorage`. */
export const LOGIN = 'login'

/** What the planner needs of Supabase: the login and the tables. */
export interface Connection {
  auth: InstanceType<typeof AuthClient>
  from: SupabaseClient['from']
}

interface Options {
  /** Where the login is kept, instead of `localStorage`. */
  storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
  fetch?: typeof globalThis.fetch
}

/**
 * `key` is the public key. The access rules in the database keep the data safe, not this key.
 * This does what `createClient` of supabase-js does, but without its live updates, file storage and server functions.
 * They come along with it even when nobody uses them, and the first page would be 25 kB bigger.
 */
export function connect(url: string, key: string, { storage, fetch = (...args) => globalThis.fetch(...args) }: Options = {}): Connection {
  const base = url.replace(/\/+$/, '')
  const auth = new AuthClient({
    url: `${base}/auth/v1`,
    headers: { Authorization: `Bearer ${key}`, apikey: key },
    // The link in the email has to work in whatever browser the email app opens.
    flowType: 'implicit',
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    storageKey: LOGIN,
    storage,
    fetch,
  })
  const tables = new PostgrestClient(`${base}/rest/v1`, {
    /** Every question carries the login. The library renews it first when it is about to end. */
    fetch: async (input, init) => {
      const { data } = await auth.getSession()
      const headers = new Headers(init?.headers)
      headers.set('apikey', key)
      headers.set('Authorization', `Bearer ${data.session?.access_token ?? key}`)
      return fetch(input, { ...init, headers })
    },
  })
  return { auth, from: tables.from.bind(tables) as Connection['from'] }
}
