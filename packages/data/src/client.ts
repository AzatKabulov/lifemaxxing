import { createClient, type SupabaseClient } from '@supabase/supabase-js'

/** Under this name the library keeps the login in `localStorage`. */
export const LOGIN = 'login'

interface Options {
  /** Where the login is kept, instead of `localStorage`. */
  storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
  fetch?: typeof globalThis.fetch
}

/** `key` is the public key. The access rules in the database keep the data safe, not this key. */
export function connect(url: string, key: string, { storage, fetch }: Options = {}): SupabaseClient {
  return createClient(url, key, {
    // The link in the email has to work in whatever browser the email app opens.
    auth: { flowType: 'implicit', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: LOGIN, storage },
    global: { fetch },
  })
}
