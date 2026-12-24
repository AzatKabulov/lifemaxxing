/**
 * demo: made-up data in memory and no login. Used by the tests and by the preview of a pull request.
 * live: the owner's own database, behind the login.
 * not-connected: a build without the address of a database.
 */
export type Config = { mode: 'demo' } | { mode: 'live'; url: string; key: string } | { mode: 'not-connected' }

function readConfig(): Config {
  if (import.meta.env.MODE === 'demo') return { mode: 'demo' }
  const url = import.meta.env.VITE_SUPABASE_URL
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
  return url && key ? { mode: 'live', url, key } : { mode: 'not-connected' }
}

export const config = readConfig()
