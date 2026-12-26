import { clockWords, lengthWords, linesOf, nextUp, todayOf, type Line, type World } from '@lifemaxxing/core'
import { useEffect, useState } from 'react'
import { burst, pop } from '../look/effects.ts'
import { play } from '../look/sounds.ts'
import { TICK_WAIT } from '../look/timing.ts'
import { Button } from '../parts/Button.tsx'
import { useLineActs } from './useLineActs.ts'

const SAYS = { now: 'Now', next: 'Next up', anytime: 'Next up', missed: 'Still open' } as const

const wordsOf = ({ rows }: World, { title, start_min, length_min }: Line) =>
  [
    `${start_min === null ? '' : `${clockWords(rows, start_min)} `}${title}`,
    start_min === null && 'any time',
    length_min !== null && lengthWords(length_min),
  ]
    .filter(Boolean)
    .join(', ')

/**
 * What to do now, or what comes next. What was just done stays for a moment, like in the list:
 * a second click takes it back, and never ticks the thing that comes after it.
 */
export function NextUp({ world }: { world: World }) {
  const { tick } = useLineActs()
  const [just, setJust] = useState<{ id: string; says: string } | null>(null)
  useEffect(() => {
    if (!just) return
    const timer = setTimeout(() => setJust(null), TICK_WAIT)
    return () => clearTimeout(timer)
  }, [just])

  const up = nextUp(world)
  const today = todayOf(world)
  const kept = just && linesOf(world.rows, today).find(({ id }) => id === just.id)
  const line = kept ?? up.line
  if (!line) return up.is === 'done' ? <p className="next">All done for today.</p> : null

  const says = kept ? just.says : up.is in SAYS ? SAYS[up.is as keyof typeof SAYS] : ''
  const isDone = line.status === 'done'
  const toggle = (button: Element) => {
    if (isDone) {
      setJust(null)
    } else {
      play('tick')
      pop(button, '+1')
      burst(button, 14)
      setJust({ id: line.id, says })
    }
    tick(line, today, !isDone)
  }

  return (
    <div className="next" data-done={isDone ? '' : undefined}>
      <p key={line.id} className="next-words">
        <em>{says}</em>
        <span>{wordsOf(world, line)}</span>
      </p>
      <Button kind="strong" aria-label={`${line.title} done`} aria-pressed={isDone} onClick={(event) => toggle(event.currentTarget)}>
        Done
      </Button>
    </div>
  )
}
