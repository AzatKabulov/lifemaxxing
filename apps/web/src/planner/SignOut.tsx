import type { Auth, Store } from '@lifemaxxxing/data'
import { useState } from 'react'
import { Button } from '../parts/Button.tsx'
import { Dialog } from '../parts/Layer.tsx'
import { usePlanner, usePlannerState } from './usePlanner.ts'

/** Saving usually takes less than a second. Nobody should have to wait much longer than that to get out. */
const PATIENCE = 2500

/** True as soon as the server has everything, false when that takes too long. */
function isSaved(planner: Store): Promise<boolean> {
  planner.wake()
  return new Promise((resolve) => {
    const answer = (saved: boolean) => {
      stop()
      clearTimeout(timer)
      resolve(saved)
    }
    const look = () => {
      if (planner.read().waiting === 0) answer(true)
    }
    const stop = planner.subscribe(look)
    const timer = setTimeout(answer, PATIENCE, false)
    look()
  })
}

/** Signing out empties this laptop. When something isn't saved yet, it asks first. */
export function SignOut({ auth }: { auth: Auth }) {
  const planner = usePlanner()
  const waiting = usePlannerState((state) => state.waiting)
  const [changes, them] = waiting === 1 ? ['One change is', 'it'] : [`${waiting} changes are`, 'them']
  const [step, setStep] = useState<'in' | 'saving' | 'asking'>('in')

  const leave = async () => {
    // Signing out has to work in any case, also when the browser can't empty its copy.
    await planner.forget().catch(() => undefined)
    await auth.signOut()
  }
  const start = async () => {
    setStep('saving')
    if (await isSaved(planner)) await leave()
    else setStep('asking')
  }
  const stay = () => setStep('in')

  return (
    <>
      <Button className="mt-4" disabled={step === 'saving'} onClick={() => void start()}>
        Sign out
      </Button>
      <Dialog
        open={step === 'asking'}
        onClose={stay}
        title={waiting > 0 ? 'Not everything is saved yet' : 'Everything is saved now'}
        actions={
          <>
            <Button kind="strong" onClick={stay}>
              Stay signed in
            </Button>
            <Button onClick={() => void leave()}>{waiting > 0 ? `Sign out and lose ${them}` : 'Sign out'}</Button>
          </>
        }
      >
        <p className="text-xl leading-8 text-soft">
          {waiting > 0
            ? `${changes} only on this laptop, because there is no connection. Signing out would lose ${them}.`
            : 'The connection is back, so nothing gets lost.'}
        </p>
      </Dialog>
    </>
  )
}
