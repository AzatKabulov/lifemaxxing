import type { SupabaseClient } from '@supabase/supabase-js'
import { LOGIN } from './client.ts'

/** What can go wrong while signing in, in the words the login page needs. */
export type SignInProblem = 'private' | 'too-many' | 'bad-email' | 'old-link' | 'offline' | 'unknown'

const BY_CODE: Record<string, SignInProblem> = {
  email_address_not_authorized: 'private',
  signup_disabled: 'private',
  over_email_send_rate_limit: 'too-many',
  over_request_rate_limit: 'too-many',
  email_address_invalid: 'bad-email',
  validation_failed: 'bad-email',
  otp_expired: 'old-link',
}

export function explainSignInProblem(error: unknown): SignInProblem {
  const { code, message, name, status } = (error ?? {}) as Partial<Record<'code' | 'message' | 'name', string>> & {
    status?: number
  }
  const known = code ? BY_CODE[code] : undefined
  if (known) return known
  if (message?.startsWith('Database error saving new user')) return 'private'
  if (name === 'AuthRetryableFetchError' || status === 0) return 'offline'
  return 'unknown'
}

/** The login service adds what went wrong to the address when it sends someone back to the site. */
export function problemInAddress(hash: string): SignInProblem | null {
  const values = new URLSearchParams(hash.replace(/^#/, ''))
  if (!values.has('error') && !values.has('error_code')) return null
  return explainSignInProblem({ code: values.get('error_code') ?? '', message: values.get('error_description') ?? '' })
}

export interface Auth {
  /**
   * Calls back with the id of the signed-in person, or null. Someone who was signed in is known at once,
   * also without a connection.
   */
  watch: (tell: (userId: string | null) => void) => () => void
  sendLink: (email: string, backTo: string) => Promise<SignInProblem | null>
  signOut: () => Promise<void>
}

export function supabaseAuth(client: SupabaseClient, storage: Pick<Storage, 'getItem'> = localStorage): Auth {
  /**
   * After an hour a login has to be renewed. As long as that isn't possible, the library says that nobody is signed in.
   * But the login is still there: only the server, or signing out, takes it away.
   */
  const kept = (): string | null => {
    try {
      const login = JSON.parse(storage.getItem(LOGIN) ?? 'null') as { user?: { id?: string } } | null
      return login?.user?.id ?? null
    } catch {
      return null
    }
  }
  return {
    watch(tell) {
      const known = kept()
      if (known) tell(known)
      const { data } = client.auth.onAuthStateChange((_event, session) => tell(session?.user.id ?? kept()))
      return () => data.subscription.unsubscribe()
    },
    async sendLink(email, backTo) {
      const { error } = await client.auth.signInWithOtp({ email, options: { emailRedirectTo: backTo } })
      return error ? explainSignInProblem(error) : null
    },
    async signOut() {
      await client.auth.signOut({ scope: 'local' })
    },
  }
}
