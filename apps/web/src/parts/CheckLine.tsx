import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { TICK_WAIT } from '../look/timing.ts'
import { burst, pop } from '../look/effects.ts'
import { play } from '../look/sounds.ts'
import { onePress } from './Button.tsx'

export const Tick = () => (
  <span className="check-circle">
    <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 12.5 10 17 19 7" />
    </svg>
  </span>
)

export interface CheckLineProps {
  title: string
  done: boolean
  /** Gives back false when it can't be ticked. Then nothing is celebrated. */
  onToggle: (done: boolean) => unknown
  /** With `onOpen` the words open the line, and only the circle ticks it. Without it the whole line ticks. */
  onOpen?: () => void
  /** For lines of the day: "14:00". An empty text keeps the column free. */
  time?: ReactNode
  note?: ReactNode
  icon?: ReactNode
  /** Right behind the title, like the star of a big thing. */
  mark?: ReactNode
  /** Stands in front of the circle, like a time or how many days in a row. */
  aside?: ReactNode
  /** What a tick looks like: light and "+1", or rays around the circle. */
  cheer?: 'light' | 'rays'
  /** For lists that are walked through with the arrow keys: only one line can be reached with Tab. */
  tabIndex?: 0 | -1
}

/** A line to tick. Light runs across it, and "+1" floats up from its circle. */
export function CheckLine(props: CheckLineProps) {
  const { title, done, onToggle, onOpen, time, note, icon, mark, aside, cheer = 'light', tabIndex } = props
  const [shown, setShown] = useState({ done, ticks: 0 })
  if (shown.done !== done) setShown({ done, ticks: shown.ticks + (done ? 1 : 0) })
  const line = useRef<HTMLDivElement>(null)
  const about = useId()

  const toggle = () => {
    if (onToggle(!done) === false || done) return
    play('tick')
    const circle = line.current?.querySelector('.check-circle')
    if (!circle) return
    if (cheer === 'rays') burst(circle)
    else pop(circle, '+1')
  }

  const words = (
    <>
      {icon}
      <span className="line-title">{title}</span>
      {mark}
      {note && <small id={`${about}-note`}>{note}</small>}
    </>
  )
  const timed = time === undefined ? undefined : ''
  const beside = aside === undefined ? undefined : ''
  const clock = time !== undefined && <time id={`${about}-time`}>{time}</time>
  const besideIt = aside !== undefined && (
    <span id={`${about}-aside`} className="line-aside">
      {aside}
    </span>
  )

  return (
    <div ref={line} className="line-box" data-done={done ? '' : undefined}>
      {done && shown.ticks > 0 && cheer === 'light' && (
        <span key={shown.ticks} aria-hidden="true">
          <span className="line-sweep">
            <i />
          </span>
          <i className="star" />
        </span>
      )}
      {onOpen ? (
        <div className="line" data-timed={timed} data-beside={beside}>
          {clock}
          <button type="button" className="line-words cursor-pointer" tabIndex={tabIndex === undefined ? undefined : -1} onClick={onOpen}>
            {words}
          </button>
          {besideIt}
          <button
            type="button"
            role="checkbox"
            className="check"
            aria-checked={done}
            aria-label={title}
            aria-describedby={`${about}-time ${about}-note ${about}-aside`}
            tabIndex={tabIndex}
            onKeyDown={onePress}
            onClick={toggle}
          >
            <Tick />
          </button>
        </div>
      ) : (
        <button type="button" role="checkbox" className="line line-all" data-timed={timed} data-beside={beside} aria-checked={done} onKeyDown={onePress} onClick={toggle}>
          {clock}
          <span className="line-words">{words}</span>
          {besideIt}
          <Tick />
        </button>
      )}
    </div>
  )
}

/**
 * Which lines still stand among the open ones. A line that was just ticked stays for a moment:
 * its light can run, and a second click takes it back before it folds away into Done.
 * What comes in done goes straight there, so nothing has to make room for it.
 */
export function useLinger(lines: readonly { id: string; done: boolean }[]): ReadonlySet<string> {
  const [waiting, setWaiting] = useState<ReadonlySet<string>>(new Set())
  const [before, setBefore] = useState(lines)
  if (before !== lines) {
    const stood = new Set(before.filter(({ id, done }) => !done || waiting.has(id)).map(({ id }) => id))
    const now = lines.filter(({ id, done }) => done && stood.has(id)).map(({ id }) => id)
    setBefore(lines)
    if (now.length !== waiting.size || now.some((id) => !waiting.has(id))) setWaiting(new Set(now))
  }
  useEffect(() => {
    if (waiting.size === 0) return
    const timer = setTimeout(() => setWaiting(new Set()), TICK_WAIT)
    return () => clearTimeout(timer)
  }, [waiting])
  return waiting
}
