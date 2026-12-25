import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { explainSignInProblem, problemInAddress, supabaseAuth } from './auth.ts'
import { connect, LOGIN } from './client.ts'

describe('why a login email could not be sent', () => {
  test.each([
    ['email_address_not_authorized', 'private'],
    ['signup_disabled', 'private'],
    ['over_email_send_rate_limit', 'too-many'],
    ['over_request_rate_limit', 'too-many'],
    ['email_address_invalid', 'bad-email'],
    ['validation_failed', 'bad-email'],
  ])('%s means %s', (code, problem) => {
    expect(explainSignInProblem({ code, message: 'something', status: 400 })).toBe(problem)
  })

  test('a refused second account reads as private', () => {
    // The trigger in the database refuses it, and the login service only says this.
    const refused = { code: 'unexpected_failure', message: 'Database error saving new user', status: 500 }
    expect(explainSignInProblem(refused)).toBe('private')
  })

  test('no connection is not the fault of the email', () => {
    expect(explainSignInProblem({ name: 'AuthRetryableFetchError', message: 'Failed to fetch', status: 0 })).toBe('offline')
  })

  test('anything else stays unknown', () => {
    expect(explainSignInProblem({ code: 'unexpected_failure', message: 'Oops', status: 500 })).toBe('unknown')
    expect(explainSignInProblem(new Error('Oops'))).toBe('unknown')
  })
})

describe('coming back from the email', () => {
  test('an old or used link is recognised in the address', () => {
    const address = '#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired'
    expect(problemInAddress(address)).toBe('old-link')
  })

  test('a refused account is recognised too', () => {
    expect(problemInAddress('#error=access_denied&error_code=signup_disabled')).toBe('private')
  })

  test('a good link and a normal address have no problem', () => {
    expect(problemInAddress('#access_token=abc&type=magiclink')).toBeNull()
    expect(problemInAddress('')).toBeNull()
  })
})

describe('who is signed in', () => {
  const OWNER = '00000000-0000-4000-8000-000000000001'
  const HOUR = 3600

  beforeEach(() => void vi.useFakeTimers())
  afterEach(() => void vi.useRealTimers())

  /** A login that ends in this many seconds, the way the library keeps it. */
  const login = (seconds: number) =>
    JSON.stringify({
      access_token: 'made-up',
      refresh_token: 'made-up-too',
      token_type: 'bearer',
      expires_in: HOUR,
      expires_at: Math.floor(Date.now() / 1000) + seconds,
      user: { id: OWNER, aud: 'authenticated', email: 'owner@example.com', app_metadata: {}, user_metadata: {}, created_at: '' },
    })

  const offline = () => Promise.reject(new TypeError('Failed to fetch'))
  const refuses = () => Promise.resolve(Response.json({ code: 400, error_code: 'refresh_token_not_found', msg: 'Not found' }, { status: 400 }))

  function opened(kept: string | null, fetch: typeof globalThis.fetch) {
    const names = new Map(kept === null ? [] : [[LOGIN, kept]])
    const storage = {
      getItem: (name: string) => names.get(name) ?? null,
      setItem: (name: string, text: string) => void names.set(name, text),
      removeItem: (name: string) => void names.delete(name),
    }
    const auth = supabaseAuth(connect('http://made-up.test', 'a-made-up-public-value', { storage, fetch }), storage)
    const told: (string | null)[] = []
    const stop = auth.watch((userId) => told.push(userId))
    return { auth, told, stop, names }
  }

  test('is known at once, before anything was asked', () => {
    expect(opened(login(HOUR), offline).told).toEqual([OWNER])
  })

  test('stays the owner without a connection, even when the login has to be renewed', async () => {
    const { told, names } = opened(login(-8 * HOUR), offline)
    await vi.advanceTimersByTimeAsync(120_000)
    expect(told.length).toBeGreaterThan(1)
    expect(new Set(told)).toEqual(new Set([OWNER]))
    expect(names.has(LOGIN)).toBe(true)
  })

  test('is nobody any more when the server has ended the login', async () => {
    const { told, names } = opened(login(-8 * HOUR), refuses)
    await vi.advanceTimersByTimeAsync(1000)
    expect(told.at(-1)).toBeNull()
    expect(names.size).toBe(0)
  })

  test.each([null, '', 'not a login', '{}', 'null'])('is nobody when this is kept: %s', async (kept) => {
    const { told } = opened(kept, offline)
    expect(told).toEqual([])
    await vi.advanceTimersByTimeAsync(1000)
    expect(new Set(told)).toEqual(new Set([null]))
  })

  test('is nobody after signing out, also without a connection', async () => {
    const { auth, told, names } = opened(login(HOUR), offline)
    const out = auth.signOut()
    await vi.advanceTimersByTimeAsync(60_000)
    await out
    expect(told.at(-1)).toBeNull()
    expect(names.size).toBe(0)
  })

  test('is not told any more after nobody wants to know', async () => {
    const { auth, told, stop } = opened(login(HOUR), offline)
    stop()
    void auth.signOut()
    await vi.advanceTimersByTimeAsync(1000)
    expect(told).toEqual([OWNER])
  })
})
