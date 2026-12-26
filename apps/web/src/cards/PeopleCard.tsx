import { habitsOf } from '@lifemaxxing/core'
import { Heart } from 'lucide-react'
import { Card } from '../parts/Card.tsx'
import type { CardProps } from './card.ts'
import { Checks } from './Checks.tsx'

/** Small things for the people you love. */
export function PeopleCard(props: CardProps) {
  const isEmpty = !habitsOf(props.world.rows, props.day).some(({ card }) => card === 'people')
  return (
    <Card title="People I love" icon={<Heart className="size-6" />} className="list-card">
      {isEmpty && <p className="card-hint">Small things for the people who matter to you.</p>}
      <Checks {...props} card="people" />
    </Card>
  )
}
