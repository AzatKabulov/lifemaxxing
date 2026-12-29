import {
  addBigThing,
  bigThingIdeas,
  bigThingsOf,
  changeItem,
  dueWords,
  itemOf,
  MOST_BIG,
  placeLeftovers,
  setBigThings,
  type Day,
  type World,
} from '@lifemaxxxing/core'
import { X } from 'lucide-react'
import { useState } from 'react'
import { RoundButton } from '../parts/Button.tsx'
import { useAct } from '../planner/useAct.ts'

const ASKS = ['What matters most?', 'And then?', 'One more?']

interface BigThingsStepProps {
  world: World
  day: Day
  /** Words that were typed and not added yet. They are not lost when the owner goes on. */
  text: string
  onText: (text: string) => void
  /** Where the lines were before they were picked. It outlives the step, so "Back" doesn't forget it. */
  before: Map<string, Day | null>
}

/** Up to three things that make this a good day, typed or picked. The field always stands in the next free place. */
export function BigThingsStep({ world, day, text, onText, before }: BigThingsStepProps) {
  const { act } = useAct()
  const { rows } = world
  const picked = bigThingsOf(rows, day)
  const ids = picked.map(({ id }) => id)

  // Ideas stay in their place, also when they are picked, so a quick second click hits what it was meant for.
  const [order, setOrder] = useState<readonly string[]>(() => [...ids, ...bigThingIdeas(world, day).map(({ id }) => id)])
  const typed = ids.filter((id) => !order.includes(id))
  if (typed.length > 0) setOrder([...order, ...typed])
  const ideas = order.map((id) => itemOf(rows, id)).filter((item) => item && item.status !== 'dropped')

  /** A second click puts a line back where it was, unless it was placed somewhere else since. */
  const putBack = (now: World, id: string) => {
    const old = before.get(id)
    if (old === undefined || old === day || itemOf(now.rows, id)?.day !== day) return []
    // Only what is left over from an earlier day has left a note there.
    if (old !== null && old < day) return placeLeftovers(now, [{ id, day: old, to: { day: old } }])
    return changeItem(now, { id, day: old })
  }

  const isFull = picked.length >= MOST_BIG
  const pick = (id: string, title: string) => {
    const isPicked = ids.includes(id)
    if (!isPicked) before.set(id, itemOf(rows, id)?.day ?? null)
    act(isPicked ? `${title} is no big thing any more` : `${title} is a big thing`, (now) => {
      const there = bigThingsOf(now.rows, day).map((item) => item.id)
      if (!isPicked) return setBigThings(now, { day, ids: [...there, id] })
      return [...setBigThings(now, { day, ids: there.filter((other) => other !== id) }), ...putBack(now, id)]
    })
  }
  const add = () => {
    act(`${text.trim()} is a big thing`, (now) => addBigThing(now, { day, text }))
    onText('')
  }

  return (
    <>
      <ol className="big-things">
        {picked.map(({ id, title }) => (
          <li key={id} data-picked="">
            <span>{title}</span>
            {/* The next one moves up under the hand, and the second click of a double click is not meant for it. */}
            <RoundButton label={`Take ${title} away`} onClick={({ detail }) => detail < 2 && pick(id, title)}>
              <X className="size-4" />
            </RoundButton>
          </li>
        ))}
        {!isFull && (
          <li key="next">
            <input
              aria-label={ASKS[picked.length]}
              placeholder={ASKS[picked.length]}
              value={text}
              autoComplete="off"
              enterKeyHint="done"
              onChange={(event) => onText(event.target.value)}
              onKeyDown={(event) => {
                // An empty field lets Enter go on to the end.
                if (event.key !== 'Enter' || event.nativeEvent.isComposing || !text.trim()) return
                event.preventDefault()
                add()
              }}
            />
          </li>
        )}
        {ASKS.slice(picked.length + 1).map((ask) => (
          <li key={ask} aria-hidden="true" />
        ))}
      </ol>
      {ideas.length > 0 && (
        <div role="group" aria-label="Ideas" className="ideas">
          {ideas.map((item) => {
            const isPicked = ids.includes(item!.id)
            const due = item!.status === 'open' ? dueWords(world, item!) : null
            return (
              <button
                key={item!.id}
                type="button"
                className="pill"
                aria-pressed={isPicked}
                disabled={isFull && !isPicked}
                onClick={() => pick(item!.id, item!.title)}
              >
                {item!.title}
                {due && <small className={due.isLate && !isPicked ? 'text-warm' : ''}> {due.words}</small>}
              </button>
            )
          })}
        </div>
      )}
    </>
  )
}
