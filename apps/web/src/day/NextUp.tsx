import { clockWords, lengthWords, nextUp, type Item, type World } from '@lifemaxxing/core'
import { useEffect, useState } from 'react'
import { burst, pop } from '../look/effects.ts'
import { play } from '../look/sounds.ts'
import { TICK_WAIT } from '../look/timing.ts'
import { Button } from '../parts/Button.tsx'
import { useLineActs } from './useLineActs.ts'

const SAYS = { now: 'Now', next: 'Next up', anytime: 'Next up', missed: 'Still open' } as const

const wordsOf = ({ rows }: World, { title, start_min, length_min }: Item) =>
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
  const kept = just && world.rows.items.get(just.id)
  const item = kept ?? up.item
  if (!item) return up.is === 'done' ? <p className="next">All done for today.</p> : null

  const says = kept ? just.says : up.is in SAYS ? SAYS[up.is as keyof typeof SAYS] : ''
  const isDone = item.status === 'done'
  const toggle = (button: Element) => {
    if (isDone) {
      setJust(null)
    } else {
      play('tick')
      pop(button, '+1')
      burst(button, 14)
      setJust({ id: item.id, says })
    }
    tick(item, !isDone)
  }

  return (
    <div className="next" data-done={isDone ? '' : undefined}>
      <p key={item.id} className="next-words">
        <em>{says}</em>
        <span>{wordsOf(world, item)}</span>
      </p>
      <Button kind="strong" aria-label={`${item.title} done`} aria-pressed={isDone} onClick={(event) => toggle(event.currentTarget)}>
        Done
      </Button>
    </div>
  )
}
