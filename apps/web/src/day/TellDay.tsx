import { addItem, clockWords, linesOf, suggestionsOf, understand, type Day, type World } from '@lifemaxxing/core'
import { ArrowUp, PenLine } from 'lucide-react'
import { useId, useMemo, useState, type ComponentProps, type KeyboardEvent, type RefObject } from 'react'
import { RoundButton } from '../parts/Button.tsx'
import { Card } from '../parts/Card.tsx'
import { say } from '../parts/messages.ts'
import { Suggestions, type Offer } from '../parts/Suggestions.tsx'
import { useAct } from '../planner/useAct.ts'
import { useSteady } from './useSteady.ts'

const MOST_LINES = 5

interface TellDayProps {
  world: World
  day: Day
  /** The card with the list has a button that brings you here. */
  field: RefObject<HTMLTextAreaElement | null>
}

/** They stay as high as they were when one of them goes away, because it was done from another card. */
function DayOffers(props: ComponentProps<typeof Suggestions>) {
  const box = useSteady<HTMLDivElement>(0, false)
  return (
    <div ref={box}>
      <Suggestions {...props} />
    </div>
  )
}

/** Type what you want to do or what you did. Below the field you see how it is understood, before anything happens. */
export function TellDay({ world, day, field }: TellDayProps) {
  const { tell } = useAct()
  const id = useId()
  const [text, setText] = useState('')
  /** Enter was pressed, but it is not clear what is meant. */
  const [isAsked, setAsked] = useState(false)
  const { lines, problem, couldRepeat } = useMemo(() => understand(world, { text, day }), [world, text, day])
  /** What was done most often lately. */
  const offers = useMemo(
    () =>
      suggestionsOf(world, day).map((one): Offer => {
        const small = typeof one.start_min === 'number' ? clockWords(world.rows, one.start_min) : undefined
        return { title: one.title, small, make: (now) => addItem(now, { ...one, day }) }
      }),
    [world, day],
  )
  const hasGym = useMemo(() => linesOf(world.rows, day).some(({ item }) => item?.title === 'Gym' && item.status === 'open'), [world.rows, day])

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
        <DayOffers key={day} world={world} offers={offers} hidden={text.trim() !== ''} />
        <div id={`${id}-meant`} className="meant" data-asked={isAsked ? '' : undefined} aria-live="polite">
          {problem ? (
            <p>{problem}</p>
          ) : (
            <>
              {/* oxlint-disable-next-line react/no-array-index-key -- the same thing can be there twice */}
              {lines.slice(0, MOST_LINES).map((line, i) => <p key={i}>{line}</p>)}
              {lines.length > MOST_LINES && <p>and {lines.length - MOST_LINES} more</p>}
              {couldRepeat && (
                <button
                  type="button"
                  className="pill every-week"
                  onClick={() => {
                    setText(`${text.trim()} every week`)
                    field.current?.focus()
                  }}
                >
                  Every week
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </Card>
  )
}
