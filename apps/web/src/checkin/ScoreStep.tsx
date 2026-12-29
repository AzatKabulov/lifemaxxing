import { dayScoreOf, type Day, type World } from '@lifemaxxxing/core'
import { useEffect, useRef } from 'react'
import { DayRings } from '../day/RingsCard.tsx'
import { burst } from '../look/effects.ts'
import { lessMotion } from '../look/look.ts'
import { play } from '../look/sounds.ts'

const COUNTS = 900

/** Counts up by the clock, so it takes as long on a slow laptop. Gives back how to stop it. */
function countUp(to: number, show: (value: number) => void, onEnd: () => void): () => void {
  const start = performance.now()
  let frame = 0
  const next = () => {
    const part = Math.min(1, (performance.now() - start) / COUNTS)
    show(Math.round(to * (1 - (1 - part) ** 4)))
    if (part === 1) onEnd()
    else frame = requestAnimationFrame(next)
  }
  frame = requestAnimationFrame(next)
  return () => cancelAnimationFrame(frame)
}

/** Every word is kind. Nothing logged is not zero, it is simply not known. */
function wordsFor(score: number | null): string {
  if (score === null) return 'Nothing was logged today. Tomorrow is a new one.'
  if (score >= 80) return 'A strong day.'
  return score >= 50 ? 'A good day.' : 'Every day counts.'
}

/** The day is closed already when this comes. The number counts up, and light bursts out of it. */
export function ScoreStep({ world, day }: { world: World; day: Day }) {
  const score = dayScoreOf(world, day)
  const number = useRef<HTMLSpanElement>(null)
  /** The next change, like one from another laptop, is simply shown. */
  const hasCounted = useRef(false)

  useEffect(() => {
    const text = number.current
    if (!text || score === null) return
    if (hasCounted.current || lessMotion()) {
      text.textContent = String(score)
      if (!hasCounted.current) play('done')
      hasCounted.current = true
      return
    }
    return countUp(
      score,
      (value) => (text.textContent = String(value)),
      () => {
        hasCounted.current = true
        burst(text, 14)
        play('done')
      },
    )
  }, [score])

  return (
    <div className="score-step">
      {score !== null && (
        <div className="score-number">
          <span ref={number} aria-hidden="true">
            0
          </span>
          <span className="sr-only">Day score {score} of 100</span>
        </div>
      )}
      <p>{wordsFor(score)}</p>
      <div className="score-rings">
        <DayRings world={world} day={day} />
      </div>
    </div>
  )
}
