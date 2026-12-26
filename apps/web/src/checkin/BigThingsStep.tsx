import {
  addBigThing,
  bigThingIdeas,
  bigThingsOf,
  changeItem,
  MOST_BIG,
  placeLeftovers,
  setBigThings,
  type Day,
  type World,
} from '@lifemaxxing/core'
import { X } from 'lucide-react'
import { useRef, useState } from 'react'
import { RoundButton } from '../parts/Button.tsx'
import { useAct } from '../planner/useAct.ts'

const ASKS = ['What matters most?', 'And then?', 'One more?']

interface BigThingsStepProps {
  world: World
  day: Day
  /** Words that were typed and not added yet. They are not lost when the owner goes on. */
  text: string
  onText: (text: string) => void
}

/** Up to three things that make this a good day, typed or picked. The field always stands in the next free place. */
export function BigThingsStep({ world, day, text, onText }: BigThingsStepProps) {
  const { act } = useAct()
  const { rows } = world
  const picked = bigThingsOf(rows, day)
  const ids = picked.map(({ id }) => id)

  // Ideas stay in their place, also when they are picked, so a quick second click hits what it was meant for.
  const [order, setOrder] = useState<readonly string[]>(() => [...ids, ...bigThingIdeas(world, day).map(({ id }) => id)])
  const typed = ids.filter((id) => !order.includes(id))
  if (typed.length > 0) setOrder([...order, ...typed])
  const ideas = order.map((id) => rows.items.get(id)).filter((item) => item && !item.deleted_at && item.status !== 'dropped')

  /** Where a line was before it was picked. A second click puts it back there. */
  const before = useRef(new Map<string, Day | null>())
  const putBack = (now: World, id: string) => {
    const old = before.current.get(id)
    if (old === undefined || old === day) return []
    return old === null ? changeItem(now, { id, day: null }) : placeLeftovers(now, [{ id, day: old, to: { day: old } }])
  }

  const isFull = picked.length >= MOST_BIG
  const pick = (id: string, title: string) => {
    const isPicked = ids.includes(id)
    if (!isPicked) before.current.set(id, rows.items.get(id)?.day ?? null)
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
            <RoundButton label={`Take ${title} away`} onClick={() => pick(id, title)}>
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
              </button>
            )
          })}
        </div>
      )}
    </>
  )
}
