import type { KeyboardEvent, ReactNode } from 'react'
import { usePicked } from './usePicked.ts'

interface PillsProps<Key extends string> {
  /** What is being picked, for screen readers. */
  label: string
  options: readonly { key: Key; name: ReactNode }[]
  value: Key
  onChange: (key: Key) => void
}

const STEP: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }

/** One of a few. Arrow keys work too. */
export function Pills<Key extends string>({ label, options, value, onChange }: PillsProps<Key>) {
  const { list, shape } = usePicked<HTMLDivElement>(value)

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const step = STEP[event.key]
    if (!step) return
    event.preventDefault()
    const now = options.findIndex(({ key }) => key === value)
    const next = options[(now + step + options.length) % options.length]
    if (!next) return
    onChange(next.key)
    list.current?.querySelector<HTMLElement>(`:scope > [data-key="${CSS.escape(next.key)}"]`)?.focus()
  }

  return (
    <div ref={list} className="pills" role="radiogroup" aria-label={label}>
      {options.map(({ key, name }) => (
        <button
          key={key}
          type="button"
          role="radio"
          className="pill"
          data-key={key}
          aria-checked={key === value}
          tabIndex={key === value ? 0 : -1}
          onClick={() => onChange(key)}
          onKeyDown={onKeyDown}
        >
          {name}
        </button>
      ))}
      <div ref={shape} className="picked pills pills-picked" aria-hidden="true">
        {options.map(({ key, name }) => (
          <span key={key} className="pill">
            {name}
          </span>
        ))}
      </div>
    </div>
  )
}
