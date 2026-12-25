import { cardsOf, gridOf, type CardKey, type Day, type World } from '@lifemaxxing/core'
import { useMemo, type CSSProperties } from 'react'
import { CARD_VIEWS } from './card.ts'

const placed = ({ wide, half }: { wide: number; half: number }): CSSProperties => ({ '--wide': wide, '--half': half })

/** All cards below the day list, in the order of the owner. Their rows never have a hole. */
export function CardGrid({ world, day, today }: { world: World; day: Day; today: Day }) {
  const { rows } = world
  const grid = useMemo(() => gridOf(cardsOf(rows).filter(({ key }) => key in CARD_VIEWS)), [rows])
  return (
    <div className="cards card-grid">
      {grid.map(({ key, ...place }) => {
        const View = CARD_VIEWS[key]!
        return (
          <div key={key} className="card-place" data-card={key} style={placed(place)}>
            <View world={world} day={day} today={today} />
          </div>
        )
      })}
    </div>
  )
}

const FIRST: readonly { key: CardKey; size: 'small' | 'wide' }[] = [
  { key: 'quick_tasks', size: 'wide' },
  { key: 'food', size: 'small' },
  { key: 'sleep', size: 'small' },
  { key: 'quit', size: 'small' },
]

/** Quiet glass in the places of the first cards, while the rows load. */
export function QuietGrid() {
  return (
    <div className="cards card-grid">
      {gridOf(FIRST).map(({ key, ...place }) => (
        <div key={key} className={`card quiet card-place ${key === 'quick_tasks' ? 'quick' : ''}`} style={placed(place)} />
      ))}
    </div>
  )
}
