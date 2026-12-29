import { dayRingsOf, type Day, type World } from '@lifemaxxxing/core'
import { Card } from '../parts/Card.tsx'
import { Rings } from '../parts/Rings.tsx'

/** Every ring keeps its place and its color, also when another one is not there. */
const PLACES = [
  { key: 'plan', name: 'Plan', of: 'done', color: '#fff' },
  { key: 'water', name: 'Water', of: 'glasses', color: 'var(--r2)' },
  { key: 'habits', name: 'Habits', of: 'done', color: 'var(--r3)' },
] as const

/** The rings of a day, and beside them the same in words. */
export function DayRings({ world, day }: { world: World; day: Day }) {
  const known = dayRingsOf(world.rows, day)
  const rings = PLACES.map((place) => {
    const ring = known.find(({ key }) => key === place.key)
    return ring ? { ...place, ...ring, value: ring.part } : null
  })
  return (
    <>
      <Rings rings={rings} />
      <ul className="legend">
        {rings.map(
          (ring, i) =>
            ring && (
              <li key={ring.key}>
                <i style={{ background: ring.color }} />
                <span>
                  {ring.name}
                  <small>
                    {ring.have} of {ring.of} {PLACES[i]!.of}
                  </small>
                </span>
                {Math.round(ring.part * 100)}%
              </li>
            ),
        )}
      </ul>
    </>
  )
}

/** How far the day is. */
export const RingsCard = (props: { world: World; day: Day }) => (
  <Card label="Rings" className="rings-card">
    <DayRings {...props} />
  </Card>
)
