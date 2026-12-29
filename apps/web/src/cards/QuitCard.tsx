import { habitsOf, NOT_YET, quitOn, slip, type QuitDay } from '@lifemaxxxing/core'
import { Plus } from 'lucide-react'
import { useState, type MouseEvent } from 'react'
import { Steps } from '../parts/Bars.tsx'
import { Button, RoundButton } from '../parts/Button.tsx'
import { Card } from '../parts/Card.tsx'
import { Chip } from '../parts/Chip.tsx'
import { Digits } from '../parts/Digits.tsx'
import { say } from '../parts/messages.ts'
import { Pills } from '../parts/Pills.tsx'
import { Suggestions } from '../parts/Suggestions.tsx'
import { useAct } from '../planner/useAct.ts'
import type { CardProps } from './card.ts'
import { ideasOf } from './habitIdeas.ts'
import { useWelcome } from './HabitLines.tsx'
import { HabitSheet } from './HabitSheet.tsx'
import { bestWords } from './habitWords.ts'
import { useOpened } from './useOpened.ts'

const YEAR = 365
/** "14d", and from the first year on "1y". */
const markWords = (days: number) => (days < YEAR ? `${days}d` : `${days / YEAR}y`)

/** Something to stay away from: how many days, the next medal, and a way to begin again without any blame. */
export function QuitCard({ world, day, today }: CardProps) {
  const { rows } = world
  const { open, setOpen, onClose, plus } = useOpened()
  const [picked, setPicked] = useState<string | null>(null)
  const all = habitsOf(rows, day).filter(({ kind }) => kind === 'quit')
  const habit = all.find(({ id }) => id === picked) ?? all[0]
  const welcome = useWelcome(!habit)
  const seen = habit && quitOn(rows, habit, day)

  return (
    <Card
      title={
        habit ? (
          // Another one is another button. Or the keys would stand on the name of the next one after "Remove".
          <button key={habit.id} type="button" className="quit-name" onClick={() => setOpen({ id: habit.id })}>
            {habit.name}
          </button>
        ) : (
          'Quitting'
        )
      }
      className="list-card quit-card"
      aside={
        <>
          {seen && seen.best > 0 && (
            <Chip tone="warm">
              Best <span className="quit-run">run </span>
              {seen.best}
            </Chip>
          )}
          <RoundButton ref={plus} label="Something new to quit" onClick={() => setOpen({ place: 'quit' })}>
            <Plus className="size-4.5" />
          </RoundButton>
        </>
      }
    >
      {welcome.shows && <p className="card-hint">Something you want to stay away from. The days without it add up here.</p>}
      <div {...welcome.box}>
        {welcome.shows && (
          <div className="mt-3">
            <Suggestions world={world} offers={ideasOf(world, 'quit', day)} />
          </div>
        )}
      </div>
      {all.length > 1 && habit && (
        <div className="mt-4">
          <Pills label="Which one" options={all.map(({ id, name }) => ({ key: id, name }))} value={habit.id} onChange={setPicked} />
        </div>
      )}
      {seen && <Run key={seen.habit.id} seen={seen} day={day} today={today} />}
      <HabitSheet world={world} day={day} today={today} open={open} onClose={onClose} />
    </Card>
  )
}

function Run({ seen: { habit, days, next, marks, slipped }, day, today }: { seen: QuitDay } & Pick<CardProps, 'day' | 'today'>) {
  const { act, tell } = useAct()
  const { id, name } = habit

  const onSlip = ({ detail }: MouseEvent) => {
    // The second click of a double click would take back what the first one told.
    if (detail > 1) return
    if (day > today) return say(NOT_YET)
    if (slipped) act(`${name}, no slip`, (now) => slip(now, { id, day, slipped: false }))
    else
      tell(
        // The day of the slip doesn't count any more, so this is the run as it stays.
        (_before, { rows }) => bestWords(quitOn(rows, habit, day).best),
        (now) => slip(now, { id, day, slipped: true }),
      )
  }
  return (
    <>
      <div className="quit-days">
        <Digits value={String(days)} size={0.90625} label={`${days} ${days === 1 ? 'day' : 'days'}`} />
      </div>
      <p className="quit-words">
        {days === 1 ? 'day' : 'days'}, next medal at {next}
      </p>
      <div className="quit-marks">
        <Steps tone="warm" parts={marks.map(({ at, part }) => ({ key: String(at), value: part, name: markWords(at) }))} />
      </div>
      <Button className="mt-5" aria-disabled={day > today} onClick={onSlip}>
        {slipped ? 'Take it back' : day === today ? 'I slipped today' : 'I slipped that day'}
      </Button>
    </>
  )
}
