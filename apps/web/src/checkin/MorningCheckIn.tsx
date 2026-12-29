import { addBigThing, bigThingsOf, feelingOf, finishCheckIn, lastLogOn, MOST_BIG, profileOf, type Day } from '@lifemaxxxing/core'
import { useState } from 'react'
import { useAct } from '../planner/useAct.ts'
import { BigThingsStep } from './BigThingsStep.tsx'
import type { CheckInProps } from './checkIn.ts'
import { CheckInLayer, type CheckInStep } from './CheckInLayer.tsx'
import { FeelStep } from './FeelStep.tsx'
import { LeftoverStep } from './LeftoverStep.tsx'
import { SleepStep } from './SleepStep.tsx'
import { WORDS } from './useCheckIn.ts'
import { isPlaced, useLeftovers } from './useLeftovers.ts'

const which = 'morning'

/** The day begins: how the night was, how you feel, what is left, and what matters today. */
export function MorningCheckIn({ world, day, step, onStep, onLeave }: CheckInProps) {
  const { act } = useAct()
  const leftovers = useLeftovers(world, { which, day })
  const isFelt = (['energy', 'mood'] as const).some((metric) => feelingOf(world.rows, { metric, which, day }) !== null)

  /** The dial saves when it is let go. The button knows it before that. */
  const [isMoved, setMoved] = useState(false)
  const [text, setText] = useState(() => sessionStorage.getItem(WORDS) ?? '')
  const type = (words: string) => {
    setText(words)
    sessionStorage.setItem(WORDS, words)
  }
  const [before] = useState(() => new Map<string, Day | null>())
  /** What still stands in the field counts too, wherever the owner goes next. */
  const keepText = () => {
    if (!text.trim()) return
    const isFull = bigThingsOf(world.rows, day).length >= MOST_BIG
    act(`${text.trim()} ${isFull ? 'added' : 'is a big thing'}`, (now) => addBigThing(now, { day, text }))
    type('')
  }

  const steps: CheckInStep[] = [
    {
      key: 'sleep',
      question: 'How did you sleep?',
      isAnswered: isMoved || lastLogOn(world.rows, 'sleep_min', day) !== undefined,
      content: <SleepStep world={world} day={day} onMove={() => setMoved(true)} />,
    },
    {
      key: 'feel',
      question: 'How do you feel?',
      isAnswered: isFelt,
      content: <FeelStep world={world} day={day} which={which} metrics={['energy', 'mood']} />,
    },
  ]
  // After a reload, what was placed is not left over any more. The step still stands there then.
  if (leftovers.lines.length > 0 || step === 'left') {
    steps.push({
      key: 'left',
      question: 'Still open from before',
      isAnswered: isPlaced(leftovers),
      content: <LeftoverStep {...leftovers} which={which} day={day} />,
    })
  }

  steps.push({
    key: 'big',
    question: 'Your 3 big things today',
    isAnswered: bigThingsOf(world.rows, day).length > 0,
    next: 'Start my day',
    content: <BigThingsStep world={world} day={day} text={text} onText={type} before={before} />,
  })

  const go = (key: string) => {
    keepText()
    onStep(key)
  }
  const leave = () => {
    keepText()
    onLeave()
  }
  const onEnd = () => {
    leave()
    act('Morning check-in done', (now) => finishCheckIn(now, { which, day }))
  }
  const name = profileOf(world.rows)?.name
  return <CheckInLayer title={name ? `Good morning, ${name}` : 'Good morning'} steps={steps} step={step} onStep={go} onEnd={onEnd} onLeave={leave} />
}
