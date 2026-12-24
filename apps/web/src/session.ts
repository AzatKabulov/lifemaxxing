import { connect, supabaseAuth, type Auth } from '@lifemaxxing/data'
import { useEffect, useState } from 'react'
import { config } from './config.ts'

export const auth: Auth | null = config.mode === 'live' ? supabaseAuth(connect(config.url, config.key)) : null

export type Session = { state: 'checking' } | { state: 'signed-out' } | { state: 'signed-in'; userId: string }

export function useSession(): Session {
  const [session, setSession] = useState<Session>({ state: 'checking' })
  useEffect(
    () => auth?.watch((userId) => setSession(userId ? { state: 'signed-in', userId } : { state: 'signed-out' })),
    [],
  )
  return session
}
