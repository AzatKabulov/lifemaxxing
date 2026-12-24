import { createClient, type SupabaseClient } from '@supabase/supabase-js'

/** `key` is the public key. The access rules in the database keep the data safe, not this key. */
export function connect(url: string, key: string): SupabaseClient {
  return createClient(url, key, {
    // The link in the email has to work in whatever browser the email app opens.
    auth: { flowType: 'implicit', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  })
}
