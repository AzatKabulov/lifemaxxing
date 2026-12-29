import { connect, supabaseAuth, supabaseServer, type Auth, type Server } from '@lifemaxxxing/data'
import { useEffect, useState } from 'react'
import { config } from './config.ts'

const client = config.mode === 'live' ? connect(config.url, config.key) : null
const server = client && supabaseServer(client)

/** Only the real site has a login. */
export const auth: Auth | null = client && supabaseAuth(client)

export type Session =
  | { state: 'checking' }
  | { state: 'signed-out'; auth: Auth }
  | { state: 'signed-in'; userId: string; server: Server }

/** Who is there, and where their planner is saved. */
function watchSession(tell: (session: Session) => void): (() => void) | undefined {
  // Written like this, the made-up server is left out of the real site.
  if (import.meta.env.MODE === 'demo') {
    void import('./planner/demo.ts').then(async ({ openDemo }) => tell({ state: 'signed-in', ...(await openDemo()) }))
    return undefined
  }
  if (!auth || !server) return undefined
  return auth.watch((userId) => tell(userId ? { state: 'signed-in', userId, server } : { state: 'signed-out', auth }))
}

export function useSession(): Session {
  const [session, setSession] = useState<Session>({ state: 'checking' })
  useEffect(() => watchSession(setSession), [])
  return session
}
