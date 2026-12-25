import { Heart } from 'lucide-react'
import { Card } from '../parts/Card.tsx'
import type { CardProps } from './card.ts'
import { Checks } from './Checks.tsx'
import { useHabitsOn } from './HabitLines.tsx'

/** Small things for the people you love. */
export function PeopleCard(props: CardProps) {
  const isEmpty = useHabitsOn(props, 'people').length === 0
  return (
    <Card title="People I love" icon={<Heart className="size-6" />} className="list-card">
      {isEmpty && <p className="card-hint">Small things for the people who matter to you.</p>}
      <Checks {...props} card="people" />
    </Card>
  )
}
