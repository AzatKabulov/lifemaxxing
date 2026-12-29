import type { Tables } from '@lifemaxxxing/core'
import { createElement } from 'react'
import { iconNamed } from '../parts/icons.ts'

interface AreaFilterProps {
  rows: Tables
  /** None of them means all. */
  picked: readonly string[]
  onPick: (keys: readonly string[]) => void
}

/** Shows only some areas of life. Several can be picked, and "All" takes the choice away. */
export function AreaFilter({ rows, picked, onPick }: AreaFilterProps) {
  const areas = [...rows.areas.values()].toSorted((a, b) => a.sort - b.sort)
  return (
    <div className="week-areas" role="group" aria-label="Life areas">
      <button type="button" className="pill" aria-pressed={picked.length === 0} onClick={() => onPick([])}>
        All
      </button>
      {areas.map(({ key, name, icon }) => {
        const isPicked = picked.includes(key)
        return (
          <button
            key={key}
            type="button"
            className="pill"
            aria-pressed={isPicked}
            onClick={() => onPick(isPicked ? picked.filter((one) => one !== key) : [...picked, key])}
          >
            {createElement(iconNamed(icon), { 'className': 'size-4', 'aria-hidden': true })}
            {name}
          </button>
        )
      })}
    </div>
  )
}
