import { dayRingsOf, type Day, type World } from '@lifemaxxing/core'
import { Card } from '../parts/Card.tsx'
import { Rings } from '../parts/Rings.tsx'

/** Every ring keeps its place and its color, also when another one is not there. */
const PLACES = [
  { key: 'plan', name: 'Plan', of: 'done', color: '#fff' },
  { key: 'water', name: 'Water', of: 'glasses', color: 'var(--r2)' },
  { key: 'habits', name: 'Habits', of: 'done', color: 'var(--r3)' },
] as const

/** How far the day is. The rings show it, and the words beside them say the same. */
export function RingsCard({ world, day }: { world: World; day: Day }) {
  const known = dayRingsOf(world.rows, day)
  const rings = PLACES.map((place) => {
    const ring = known.find(({ key }) => key === place.key)
    return ring ? { ...place, ...ring, value: ring.part } : null
  })
  return (
    <Card label="Rings" className="rings-card">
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
    </Card>
  )
}
