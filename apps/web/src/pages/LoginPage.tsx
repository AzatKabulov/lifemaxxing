import { problemInAddress, type Auth, type SignInProblem } from '@lifemaxxxing/data'
import { useEffect, useId, useState, type FormEvent } from 'react'
import { Logo } from '../parts/Logo.tsx'

const EXPLAIN: Record<SignInProblem, string> = {
  private: 'This planner is private. It only opens for its owner.',
  'too-many': 'Only two emails an hour are possible. Try again a little later.',
  'bad-email': "That doesn't look like a full email address.",
  'old-link': 'That link was already used or is too old. Send yourself a new one.',
  offline: "Can't reach the server. Check your internet and try again.",
  unknown: "That didn't work. Try again in a minute.",
}

// Read before the login service cleans up the address.
const cameBackWith = problemInAddress(window.location.hash)

const WAIT_SECONDS = 60

export function LoginPage({ auth }: { auth: Auth }) {
  const field = useId()
  const [email, setEmail] = useState('')
  const [sentTo, setSentTo] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<SignInProblem | null>(cameBackWith)
  const [wait, setWait] = useState(0)

  useEffect(() => {
    if (cameBackWith) window.history.replaceState(null, '', window.location.pathname)
  }, [])

  useEffect(() => {
    if (wait === 0) return
    const timer = setTimeout(() => setWait(wait - 1), 1000)
    return () => clearTimeout(timer)
  }, [wait])

  async function send(event: FormEvent) {
    event.preventDefault()
    if (busy || wait > 0) return
    setBusy(true)
    setProblem(null)
    const found = await auth.sendLink(email.trim(), window.location.origin)
    setBusy(false)
    setProblem(found)
    if (!found) {
      setSentTo(email.trim())
      setWait(WAIT_SECONDS)
    }
  }

  return (
    <main className="grid min-h-dvh place-items-center p-7">
      <form className="card w-full max-w-[34rem] p-10" onSubmit={(event) => void send(event)}>
        <Logo />
        <h1 className="mt-8 text-4xl font-light">
          Welcome <b className="font-medium">back</b>
        </h1>
        <p className="mt-3 text-xl text-soft">You get an email with a link. One click and you&apos;re in.</p>

        <label htmlFor={field} className="mt-8 block text-lg text-soft">
          Your email
        </label>
        <input
          id={field}
          className="field mt-2 w-full"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
        <button type="submit" className="button button-strong mt-5 w-full py-3.5 text-xl" disabled={busy || wait > 0}>
          {busy ? 'Sending' : wait > 0 ? `Send again in ${wait} s` : sentTo ? 'Send again' : 'Send me the link'}
        </button>

        <p className="mt-5 min-h-14 text-lg" role="status">
          {problem ? EXPLAIN[problem] : sentTo ? `Sent to ${sentTo}. The link works once, for one hour.` : ''}
        </p>
      </form>
    </main>
  )
}
