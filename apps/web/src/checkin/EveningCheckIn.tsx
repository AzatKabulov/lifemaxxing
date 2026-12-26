import { dayRowOf, dayScoreOf, feelingOf, finishCheckIn, saveGoodThing } from '@lifemaxxing/core'
import { useCallback, useState } from 'react'
import { useAct } from '../planner/useAct.ts'
import type { CheckInProps } from './checkIn.ts'
import { CheckInLayer, type CheckInStep } from './CheckInLayer.tsx'
import { DoneStep, hasDoables } from './DoneStep.tsx'
import { FeelStep } from './FeelStep.tsx'
import { GoodThingStep } from './GoodThingStep.tsx'
import { LeftoverStep } from './LeftoverStep.tsx'
import { ScoreStep } from './ScoreStep.tsx'
import { LAST } from './useCheckIn.ts'
import { useLeftovers } from './useLeftovers.ts'

const which = 'evening'

/** The day ends: what got done, what is left, how it was, one good thing, and its score. */
export function EveningCheckIn({ world, day, step, onStep, onLeave }: CheckInProps) {
  const { act } = useAct()
  const leftovers = useLeftovers(world, { which, day })
  const saved = dayRowOf(world.rows, day)?.good_thing ?? ''
  /** What is being typed, or null when nothing was touched. */
  const [typed, setTyped] = useState<string | null>(null)
  const text = typed ?? saved

  const keepText = useCallback(() => {
    if (typed === null) return
    if (typed.trim() !== saved) act('One good thing saved', (now) => saveGoodThing(now, { day, text: typed }))
    setTyped(null)
  }, [act, day, saved, typed])
  /** It can be done again: then the day is sealed with what was changed after that. */
  const finish = () => act('Day closed', (now) => finishCheckIn(now, { which, day }))

  const score = step === LAST ? dayScoreOf(world, day) : null
  const steps: CheckInStep[] = []
  if (hasDoables(world, day)) {
    steps.push({ key: 'done', question: 'What got done?', isAnswered: false, next: 'Next', content: <DoneStep world={world} day={day} /> })
  }
  // After a reload, what was placed is not left over any more. The step still stands there then.
  if (leftovers.lines.length > 0 || step === 'left') {
    steps.push({
      key: 'left',
      question: 'What about the rest?',
      isAnswered: leftovers.lines.some(({ answer }) => answer !== null),
      content: <LeftoverStep {...leftovers} which={which} day={day} />,
    })
  }
  steps.push(
    {
      key: 'feel',
      question: 'How was your day?',
      isAnswered: feelingOf(world.rows, { metric: 'mood', which, day }) !== null,
      content: <FeelStep world={world} day={day} which={which} metrics={['mood']} />,
    },
    {
      key: 'good',
      question: 'One good thing',
      isAnswered: text.trim() !== '',
      content: <GoodThingStep text={text} onText={setTyped} onRest={keepText} />,
    },
    {
      key: LAST,
      question: 'Your day',
      isAnswered: true,
      next: 'Good night',
      holds: true,
      ...(score !== null && { says: `Day score ${score} of 100` }),
      content: <ScoreStep world={world} day={day} />,
    },
  )

  const go = (key: string) => {
    keepText()
    // Before anything moves, so the score that counts up is the one that is kept.
    if (key === LAST) finish()
    onStep(key)
  }
  const leave = () => {
    keepText()
    onLeave()
  }
  const onEnd = () => {
    onLeave()
    finish()
  }
  return <CheckInLayer title="Close your day" steps={steps} step={step} onStep={go} onEnd={onEnd} onLeave={leave} />
}
