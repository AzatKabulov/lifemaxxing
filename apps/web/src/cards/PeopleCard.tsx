import { Heart } from 'lucide-react'
import { Card } from '../parts/Card.tsx'
import type { CardProps } from './card.ts'
import { Checks } from './Checks.tsx'

/** Small things for the people you love. */
export function PeopleCard(props: CardProps) {
  return (
    <Card title="People I love" icon={<Heart className="size-6" />} className="list-card">
      <Checks {...props} card="people" hint="Small things for the people who matter to you." />
    </Card>
  )
}
