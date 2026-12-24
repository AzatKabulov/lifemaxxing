import { describe, expect, test } from 'vitest'
import { explainSignInProblem, problemInAddress } from './auth.ts'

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
