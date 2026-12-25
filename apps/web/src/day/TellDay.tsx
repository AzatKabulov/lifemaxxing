import { addItem, clockWords, linesOf, rowId, suggestionsOf, understand, type Day, type Suggestion, type World } from '@lifemaxxing/core'
import type { Step } from '@lifemaxxing/data'
import { ArrowUp, Check, PenLine, Plus } from 'lucide-react'
import { useEffect, useId, useMemo, useState, type FocusEvent, type KeyboardEvent, type RefObject } from 'react'
import { TICK_WAIT } from '../look/timing.ts'
import { RoundButton } from '../parts/Button.tsx'
import { Card } from '../parts/Card.tsx'
import { hush, say } from '../parts/messages.ts'
import { useAct } from '../planner/useAct.ts'
import { usePlanner } from '../planner/usePlanner.ts'

const MOST_LINES = 5

interface TellDayProps {
  world: World
  day: Day
  /** The card with the list has a button that brings you here. */
  field: RefObject<HTMLTextAreaElement | null>
}

/** Type what you want to do or what you did. Below the field you see how it is understood, before anything happens. */
export function TellDay({ world, day, field }: TellDayProps) {
  const { tell } = useAct()
  const id = useId()
  const [text, setText] = useState('')
  /** Enter was pressed, but it is not clear what is meant. */
  const [isAsked, setAsked] = useState(false)
  const { lines, problem } = useMemo(() => understand(world, { text, day }), [world, text, day])
  const hasGym = useMemo(() => linesOf(world.rows, day).some(({ title, status }) => title === 'Gym' && status === 'open'), [world.rows, day])

  const send = () => {
    field.current?.focus()
    if (!text.trim()) return
    let isClear = false
    const step = tell(
      () => (lines.length === 1 ? lines[0]! : `${lines.length} things written down`),
      (now) => {
        const meant = understand(now, { text, day })
        isClear = meant.problem === null
        return meant.changes
      },
    )
    setAsked(!isClear)
    if (!isClear) return
    setText('')
    if (!step) say('It is like that already.')
  }

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return
    event.preventDefault()
    send()
  }

  return (
    <Card label="Tell me your day">
      <label htmlFor={id} className="tell-head">
        <span className="orb" aria-hidden="true">
          <PenLine className="size-7" />
        </span>
        <span>
          <b>Tell me your day</b>
          <small>{hasGym ? 'Try "move gym to 6 pm"' : 'Try "gym 6pm 60 min"'}</small>
        </span>
      </label>
      <div className="tell">
        <textarea
          ref={field}
          id={id}
          rows={1}
          aria-label="Tell me your day"
          aria-describedby={`${id}-meant`}
          placeholder="Type it here"
          enterKeyHint="send"
          autoComplete="off"
          value={text}
          onChange={(event) => {
            setText(event.target.value)
            setAsked(false)
          }}
          onKeyDown={onKeyDown}
        />
        <RoundButton label="Send" kind="white" onClick={send}>
          <ArrowUp className="size-5" />
        </RoundButton>
      </div>
      <div className="tell-below">
        <Suggestions key={day} world={world} day={day} hidden={text.trim() !== ''} />
        <div id={`${id}-meant`} className="meant" data-asked={isAsked ? '' : undefined} aria-live="polite">
          {problem ? (
            <p>{problem}</p>
          ) : (
            <>
              {/* oxlint-disable-next-line react/no-array-index-key -- the same thing can be there twice */}
              {lines.slice(0, MOST_LINES).map((line, i) => <p key={i}>{line}</p>)}
              {lines.length > MOST_LINES && <p>and {lines.length - MOST_LINES} more</p>}
            </>
          )}
        </div>
      </div>
    </Card>
  )
}

interface Kept {
  list: readonly Suggestion[]
  /** What was added from here, by its title. */
  steps: ReadonlyMap<string, Step>
}

/**
 * Things to add with one click: what was done most often lately. As long as the mouse is on them they stay where they
 * are, so the next click never hits another one. A second click takes it back.
 */
function Suggestions({ world, day, hidden }: { world: World; day: Day; hidden: boolean }) {
  const { tell } = useAct()
  const planner = usePlanner()
  const fresh = useMemo(() => suggestionsOf(world, day), [world, day])
  const [kept, setKept] = useState<Kept | null>(null)
  const { list, steps } = kept ?? { list: fresh, steps: new Map<string, Step>() }

  /** The mouse or the keys are on them. */
  const [isInside, setInside] = useState(false)
  useEffect(() => {
    if (isInside || !kept) return
    const timer = setTimeout(() => setKept(null), TICK_WAIT)
    return () => clearTimeout(timer)
  }, [isInside, kept])

  /** Undo or another tab can take it away again. */
  const isThere = (step: Step | undefined) => {
    const item = step && world.rows.items.get(rowId(step.changes[0]!))
    return Boolean(item && !item.deleted_at)
  }

  const pick = (one: Suggestion) => {
    const next = new Map(steps)
    const step = steps.get(one.title)
    if (step && isThere(step)) {
      planner.undo(step)
      hush()
      next.delete(one.title)
    } else {
      const made = tell(`${one.title} added`, (now) => addItem(now, { ...one, day }))
      if (made) next.set(one.title, made)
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
        const isAdded = isThere(steps.get(one.title))
        return (
          <button key={one.title} type="button" className="pill" aria-pressed={isAdded} aria-label={`Add ${one.title}`} onClick={() => pick(one)}>
            {isAdded ? <Check className="size-4" /> : <Plus className="size-4" />}
            {one.title}
            {typeof one.start_min === 'number' && <small>{clockWords(world.rows, one.start_min)}</small>}
          </button>
        )
      })}
    </div>
  )
}
