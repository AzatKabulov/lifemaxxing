import { COLORS } from '@lifemaxxing/core'
import { useRef, type KeyboardEvent } from 'react'
import { spreadRing } from '../look/effects.ts'
import { setLook, useLook } from '../look/look.ts'
import { play } from '../look/sounds.ts'

const STEP: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }

interface ColorPickerProps {
  /** Something else needs the room: the name of the color only shows in a wide window. */
  isShort?: boolean
}

/** The seven colors. A new one applies at once, and a soft ring spreads from its circle. */
export function ColorPicker({ isShort = false }: ColorPickerProps) {
  const { color } = useLook()
  const list = useRef<HTMLDivElement>(null)
  const name = COLORS.find(({ key }) => key === color)?.name

  const pick = (index: number) => {
    const next = COLORS[(index + COLORS.length) % COLORS.length]!
    const ball = list.current?.querySelector<HTMLElement>(`button[data-color="${next.key}"]`)
    if (next.key !== color) {
      if (ball) spreadRing(ball)
      setLook({ color: next.key })
      play('tick')
    }
    ball?.focus()
  }

  const onKeyDown = (event: KeyboardEvent) => {
    const step = STEP[event.key]
    if (!step) return
    event.preventDefault()
    pick(COLORS.findIndex(({ key }) => key === color) + step)
  }

  return (
    <div
      ref={list}
      role="radiogroup"
      aria-label="Color"
      className={`flex items-center gap-2 rounded-full border-[1.3px] border-line bg-white/7 px-3 py-[0.6875rem] text-[1.1875rem] sm:gap-3 sm:pr-4 ${isShort ? 'sm:pl-4 min-[1500px]:pl-6' : 'sm:pl-6'}`}
    >
      <span className={`hidden min-w-[8rem] ${isShort ? 'min-[1500px]:inline' : 'sm:inline'}`} aria-hidden="true">
        {name}
      </span>
      {COLORS.map(({ key, name }, index) => (
        <button
          key={key}
          type="button"
          role="radio"
          className="color-ball"
          data-color={key}
          aria-label={name}
          title={name}
          aria-checked={key === color}
          tabIndex={key === color ? 0 : -1}
          onClick={() => pick(index)}
          onKeyDown={onKeyDown}
        />
      ))}
    </div>
  )
}
