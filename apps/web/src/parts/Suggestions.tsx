import type { World } from '@lifemaxxxing/core'
import type { Step } from '@lifemaxxxing/data'
import { Check, Plus } from 'lucide-react'
import { useEffect, useState, type FocusEvent } from 'react'
import { TICK_WAIT } from '../look/timing.ts'
import { useAct, type Make } from '../planner/useAct.ts'
import { usePlanner } from '../planner/usePlanner.ts'
import { onePress } from './Button.tsx'
import { hush } from './messages.ts'

export interface Offer {
  title: string
  /** Said in small behind it, like the time it is usually at. */
  small?: string | undefined
  /** What one click does. */
  make: Make
}

interface SuggestionsProps {
  world: World
  /** What fits right now. */
  offers: readonly Offer[]
  hidden?: boolean
}

interface Kept {
  list: readonly Offer[]
  /** What was added from here, by its title. */
  steps: ReadonlyMap<string, Step>
}

/** Undo or another tab can take it away again. */
const isThere = ({ rows }: World, step: Step | undefined): boolean =>
  Boolean(
    step?.changes.some((change) => {
      const row = change.op === 'add' && (change.table === 'items' || change.table === 'habits') && rows[change.table].get(change.row.id)
      return row && !row.deleted_at
    }),
  )

/**
 * Things to add with one click. As long as the mouse or the keys are on them they stay where they are, so the next
 * click never hits another one. A second click takes it back.
 */
export function Suggestions({ world, offers, hidden = false }: SuggestionsProps) {
  const { tell } = useAct()
  const planner = usePlanner()
  const [kept, setKept] = useState<Kept | null>(null)
  const { list, steps } = kept ?? { list: offers, steps: new Map<string, Step>() }

  /** The mouse or the keys are on them. */
  const [isInside, setInside] = useState(false)
  useEffect(() => {
    if (isInside || !kept) return
    const timer = setTimeout(() => setKept(null), TICK_WAIT)
    return () => clearTimeout(timer)
  }, [isInside, kept])

  const pick = ({ title, make }: Offer) => {
    const next = new Map(steps)
    const step = steps.get(title)
    if (step && isThere(world, step)) {
      planner.undo(step)
      hush()
      next.delete(title)
    } else {
      const made = tell(`${title} added`, make)
      if (made) next.set(title, made)
    }
    setKept({ list, steps: next })
  }

  return (
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- it only looks if somebody is there
    <div
      role="group"
      aria-label="Suggestions"
      className="suggestions"
      data-hidden={hidden ? '' : undefined}
      onPointerEnter={() => setInside(true)}
      onPointerLeave={() => setInside(false)}
      onFocus={() => setInside(true)}
      onBlur={(event: FocusEvent) => setInside(event.currentTarget.contains(event.relatedTarget))}
    >
      {list.map((one) => {
        const isAdded = isThere(world, steps.get(one.title))
        return (
          <button key={one.title} type="button" className="pill" aria-pressed={isAdded} aria-label={`Add ${one.title}`} onKeyDown={onePress} onClick={() => pick(one)}>
            {isAdded ? <Check className="size-4" /> : <Plus className="size-4" />}
            {one.title}
            {one.small && <small>{one.small}</small>}
          </button>
        )
      })}
    </div>
  )
}
