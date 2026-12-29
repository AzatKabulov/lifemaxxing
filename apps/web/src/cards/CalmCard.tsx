import { amountOn, breathAt, NOT_YET, spentOn, wholeMinutes, type Calm } from '@lifemaxxxing/core'
import { Wind } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useLessMotion } from '../look/look.ts'
import { Button } from '../parts/Button.tsx'
import { Card } from '../parts/Card.tsx'
import { Chip } from '../parts/Chip.tsx'
import { Digits } from '../parts/Digits.tsx'
import { Pills } from '../parts/Pills.tsx'
import type { CardProps } from './card.ts'
import { Checks } from './Checks.tsx'
import { useBreathing } from './useBreathing.ts'

const LENGTHS = [
  { key: '1', name: '1 min' },
  { key: '3', name: '3 min' },
  { key: '5', name: '5 min' },
] as const
type Length = (typeof LENGTHS)[number]['key']

/** A few minutes of slow breathing. It only runs today, other days show what there was. */
export function CalmCard({ world, day, today }: CardProps) {
  const minutes = amountOn(world.rows, 'calm_min', day) ?? 0
  const isToday = day === today
  return (
    <Card
      title="Calm mind"
      icon={<Wind className="size-6" />}
      aside={isToday && minutes > 0 && <Chip>{minutes} min today</Chip>}
    >
      {isToday ? <Breathing /> : <OtherDay minutes={minutes} isAhead={day > today} />}
      <Checks world={world} day={day} today={today} card="calm" />
    </Card>
  )
}

function OtherDay({ minutes, isAhead }: { minutes: number; isAhead: boolean }) {
  if (minutes === 0) return <p className="card-hint">{isAhead ? NOT_YET : 'No calm minutes on this day.'}</p>
  return (
    <div className="calm-minutes">
      <Digits value={String(minutes)} size={0.6} label={`${minutes} minutes`} />
      <p>calm {minutes === 1 ? 'minute' : 'minutes'}</p>
    </div>
  )
}

function Breathing() {
  const [length, setLength] = useState<Length>('3')
  const { calm, spent, isDone, start, stop } = useBreathing()
  const words = calm ? { in: 'Breathe in', out: 'Breathe out' }[breathAt(spent).is] : isDone ? 'Well done' : 'In for 4,\nout for 6'
  return (
    <div className="calm">
      <BreathCircle calm={calm} words={words} />
      <div className="calm-foot">
        {/* The pills keep their room while it runs, so the button stays under the hand. */}
        <div className="calm-length" data-runs={calm ? '' : undefined}>
          <Pills label="How long" options={LENGTHS} value={length} onChange={setLength} />
          {calm && (
            <p>
              Minute {Math.min(Number(length), wholeMinutes(spent) + 1)} of {length}
            </p>
          )}
        </div>
        <Button
          kind={calm ? 'plain' : 'strong'}
          className="calm-button"
          onClick={({ detail }) => {
            // The second click of a double click belongs to the first one.
            if (detail > 1) return
            if (calm) stop()
            else start(Number(length))
          }}
        >
          {calm ? 'Stop' : 'Start'}
        </Button>
      </div>
    </div>
  )
}

/** How small it gets, so that the words always fit into it. */
const SMALLEST = 0.62

/** Every picture asks the clock how full the breath is. Nothing is drawn while nobody can see it. */
function BreathCircle({ calm, words }: { calm: Calm | null; words: string }) {
  const less = useLessMotion()
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const circle = box.current
    if (!circle) return
    const show = (size: number) => circle.style.setProperty('--full', size.toFixed(4))
    if (!calm) return show(0)
    let frame = 0
    const draw = () => {
      show(breathAt(spentOn(calm, new Date())).size)
      if (calm.since) frame = requestAnimationFrame(draw)
    }
    const watcher = new IntersectionObserver((entries) => {
      cancelAnimationFrame(frame)
      if (entries.at(-1)!.isIntersecting) draw()
    })
    watcher.observe(circle)
    return () => {
      watcher.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [calm])

  return (
    <div ref={box} className="breath" data-runs={calm ? '' : undefined} style={{ '--smallest': SMALLEST }}>
      {less ? (
        <svg viewBox="0 0 100 100" aria-hidden="true">
          <circle cx="50" cy="50" r="47" />
          <circle cx="50" cy="50" r="47" pathLength="1" className="breath-ring" />
        </svg>
      ) : (
        <i />
      )}
      <p aria-live="polite">{words}</p>
    </div>
  )
}
