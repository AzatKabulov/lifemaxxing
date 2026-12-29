import { NOT_YET } from '@lifemaxxxing/core'
import type { KeyboardEvent, ReactNode, SyntheticEvent } from 'react'
import { say } from '../parts/messages.ts'

interface NotYetProps {
  /** The day that is open has not come yet. */
  isAhead: boolean
  className?: string
  children: ReactNode
}

const GOES_ON = new Set(['Tab', 'Shift', 'Escape', 'Control', 'Alt', 'Meta'])

const stop = (event: SyntheticEvent) => {
  event.preventDefault()
  event.stopPropagation()
}
const refuse = (event: SyntheticEvent) => {
  stop(event)
  say(NOT_YET)
}

/**
 * Around everything that logs something. On a day that has not come yet, none of it does anything, and who tries it
 * reads why. The keys still reach it, so a screen reader finds it too.
 */
export function NotYet({ isAhead, className, children }: NotYetProps) {
  const off = isAhead && {
    'aria-disabled': true,
    onPointerDownCapture: stop,
    onClickCapture: refuse,
    onBeforeInputCapture: refuse,
    onKeyDownCapture: (event: KeyboardEvent) => {
      if (!GOES_ON.has(event.key) && !event.ctrlKey && !event.metaKey && !event.altKey) refuse(event)
    },
  }
  return (
    <div role="group" className={`not-yet ${className ?? ''}`} {...off}>
      {children}
    </div>
  )
}
