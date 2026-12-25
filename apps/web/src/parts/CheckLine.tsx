import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { TICK_WAIT } from '../look/timing.ts'
import { pop } from '../look/effects.ts'
import { play } from '../look/sounds.ts'

const Tick = () => (
  <span className="check-circle">
    <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 12.5 10 17 19 7" />
    </svg>
  </span>
)

export interface CheckLineProps {
  title: string
  done: boolean
  onToggle: (done: boolean) => void
  /** With `onOpen` the words open the line, and only the circle ticks it. Without it the whole line ticks. */
  onOpen?: () => void
  /** For lines of the day: "14:00". An empty text keeps the column free. */
  time?: ReactNode
  note?: ReactNode
  icon?: ReactNode
  /** For lists that are walked through with the arrow keys: only one line can be reached with Tab. */
  tabIndex?: 0 | -1
}

/** A line to tick. Light runs across it, and "+1" floats up from its circle. */
export function CheckLine({ title, done, onToggle, onOpen, time, note, icon, tabIndex }: CheckLineProps) {
  const [shown, setShown] = useState({ done, ticks: 0 })
  if (shown.done !== done) setShown({ done, ticks: shown.ticks + (done ? 1 : 0) })
  const line = useRef<HTMLDivElement>(null)
  const about = useId()

  const toggle = () => {
    if (!done) {
      play('tick')
      const circle = line.current?.querySelector('.check-circle')
      if (circle) pop(circle, '+1')
    }
    onToggle(!done)
  }

  const words = (
    <>
      {icon}
      <span className="line-title">{title}</span>
      {note && <small id={`${about}-note`}>{note}</small>}
    </>
  )
  const timed = time === undefined ? undefined : ''
  const clock = time !== undefined && <time id={`${about}-time`}>{time}</time>

  return (
    <div ref={line} className="line-box" data-done={done ? '' : undefined}>
      {done && shown.ticks > 0 && (
        <span key={shown.ticks} aria-hidden="true">
          <span className="line-sweep">
            <i />
          </span>
          <i className="star" />
        </span>
      )}
      {onOpen ? (
        <div className="line" data-timed={timed}>
          {clock}
          <button type="button" className="line-words cursor-pointer" tabIndex={tabIndex === undefined ? undefined : -1} onClick={onOpen}>
            {words}
          </button>
          <button
            type="button"
            role="checkbox"
            className="check"
            aria-checked={done}
            aria-label={title}
            aria-describedby={`${about}-time ${about}-note`}
            tabIndex={tabIndex}
            onClick={toggle}
          >
            <Tick />
          </button>
        </div>
      ) : (
        <button type="button" role="checkbox" className="line line-all" data-timed={timed} aria-checked={done} onClick={toggle}>
          {clock}
          <span className="line-words">{words}</span>
          <Tick />
        </button>
      )}
    </div>
  )
}

/**
 * Which lines still stand among the open ones. A line that was just ticked stays for a moment:
 * its light can run, and a second click takes it back before it folds away into Done.
 */
export function useLinger(done: readonly string[]): ReadonlySet<string> {
  const [waiting, setWaiting] = useState<ReadonlySet<string>>(new Set())
  const [before, setBefore] = useState(done)
  if (before !== done) {
    const known = new Set(before)
    const fresh = done.filter((id) => !known.has(id))
    const still = [...waiting].filter((id) => done.includes(id))
    setBefore(done)
    if (fresh.length > 0 || still.length !== waiting.size) setWaiting(new Set([...still, ...fresh]))
  }
  useEffect(() => {
    if (waiting.size === 0) return
    const timer = setTimeout(() => setWaiting(new Set()), TICK_WAIT)
    return () => clearTimeout(timer)
  }, [waiting])
  return waiting
}
