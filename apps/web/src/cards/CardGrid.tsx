import { allCardsOf, cardsOf, gridOf, type CardKey, type CardRow, type Day, type GridPlace, type Tables, type World } from '@lifemaxxxing/core'
import { Link } from '@tanstack/react-router'
import { useMemo, type CSSProperties } from 'react'
import { CARD_VIEWS } from './card.ts'

/** This version can draw it. A newer one on another laptop may have more cards. */
const isDrawn = ({ key }: CardRow) => key in CARD_VIEWS

/** Every card that this version has, also the hidden ones, in the order of the owner. */
export const drawnCards = (rows: Tables): CardRow[] => allCardsOf(rows).filter(isDrawn)

/** Where each card of Today stands. The small Today on Edit uses it too, so both always have the same rows. */
export const gridNow = (rows: Tables): GridPlace<CardKey>[] => gridOf(cardsOf(rows).filter(isDrawn))

export const placed = ({ wide, half }: { wide: number; half: number }): CSSProperties => ({ '--wide': wide, '--half': half })

/** All cards below the day list, in the order of the owner. Their rows never have a hole. */
export function CardGrid({ world, day, today }: { world: World; day: Day; today: Day }) {
  const { rows } = world
  const grid = useMemo(() => gridNow(rows), [rows])
  if (grid.length === 0) {
    return (
      <p className="mt-6 text-center text-lg text-soft">
        Your other cards are hidden
        <Link to="/edit" className="button button-quiet ml-2 text-white">
          Edit
        </Link>
      </p>
    )
  }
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
