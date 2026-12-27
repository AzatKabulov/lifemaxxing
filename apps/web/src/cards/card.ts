import type { CardKey, Day, World } from '@lifemaxxing/core'
import type { FC } from 'react'
import { QuickTasks } from '../day/QuickTasks.tsx'
import { FocusCard } from './FocusCard.tsx'
import { FoodCard } from './FoodCard.tsx'
import { MoveCard } from './MoveCard.tsx'
import { ReadingCard } from './ReadingCard.tsx'
import { SleepCard } from './SleepCard.tsx'
import { CalmCard } from './CalmCard.tsx'
import { ProjectsCard } from './ProjectsCard.tsx'
import { QuoteCard } from './QuoteCard.tsx'
import { HabitsCard } from './HabitsCard.tsx'
import { PeopleCard } from './PeopleCard.tsx'
import { QuitCard } from './QuitCard.tsx'
import { SupplementsCard } from './SupplementsCard.tsx'

export interface CardProps {
  world: World
  /** The day that is open. A past day can be changed like today, on a future one nothing can be logged. */
  day: Day
  today: Day
}

/** What draws each card. One without a drawing stays off the page. */
export const CARD_VIEWS: Partial<Record<CardKey, FC<CardProps>>> = {
  quick_tasks: QuickTasks,
  focus: FocusCard,
  food: FoodCard,
  sleep: SleepCard,
  move: MoveCard,
  reading: ReadingCard,
  calm: CalmCard,
  projects: ProjectsCard,
  quote: QuoteCard,
  quit: QuitCard,
  supplements: SupplementsCard,
  habits: HabitsCard,
  people: PeopleCard,
}
