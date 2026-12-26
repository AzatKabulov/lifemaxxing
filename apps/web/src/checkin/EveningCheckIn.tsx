import { feelingOf, finishCheckIn } from '@lifemaxxing/core'
import { useAct } from '../planner/useAct.ts'
import type { CheckInProps } from './checkIn.ts'
import { CheckInLayer, type CheckInStep } from './CheckInLayer.tsx'
import { FeelStep } from './FeelStep.tsx'
import { LeftoverStep } from './LeftoverStep.tsx'
import { useLeftovers } from './useLeftovers.ts'

const which = 'evening'

/** The day ends: what got done, what is left, how it was, and its score. */
export function EveningCheckIn({ world, day, step, onStep, onLeave }: CheckInProps) {
  const { act } = useAct()
  const leftovers = useLeftovers(world, { which, day })

  const steps: CheckInStep[] = []
  // After a reload, what was placed is not left over any more. The step still stands there then.
  if (leftovers.lines.length > 0 || step === 'left') {
    steps.push({
      key: 'left',
      question: 'What about the rest?',
      isAnswered: leftovers.lines.some(({ answer }) => answer !== null),
      content: <LeftoverStep {...leftovers} which={which} day={day} />,
    })
  }
  steps.push({
    key: 'feel',
    question: 'How was your day?',
    isAnswered: feelingOf(world.rows, { metric: 'mood', which, day }) !== null,
    content: <FeelStep world={world} day={day} which={which} metrics={['mood']} />,
  })

  const onEnd = () => {
    onLeave()
    act('Evening check-in done', (now) => finishCheckIn(now, { which, day }))
  }
  return <CheckInLayer title="Close your day" steps={steps} step={step} onStep={onStep} onEnd={onEnd} onLeave={onLeave} />
}
