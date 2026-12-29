import { addHabit, findArea, type AreaKey, type Day, type Habit, type HabitFields, type NewHabit, type World } from '@lifemaxxxing/core'
import type { Offer } from '../parts/Suggestions.tsx'

/** Where a habit stands: on a card of its own kind, or as a check on another card. */
export type HabitPlace = 'habits' | 'quit' | NonNullable<Habit['card']>

export const placeOf = ({ kind, card }: Habit): HabitPlace => (kind === 'quit' ? 'quit' : (card ?? 'habits'))

/** What every new one there has. */
export const newAt = (place: HabitPlace): Pick<NewHabit, 'kind' | 'card'> =>
  place === 'quit' ? { kind: 'quit' } : { card: place === 'habits' ? null : place }

interface Idea extends Omit<HabitFields, 'area_id'> {
  name: string
  area?: AreaKey
}

/** Never with a dose: that stands on the pack, or a doctor says it. */
const IDEAS: Record<HabitPlace, readonly Idea[]> = {
  habits: [
    { name: 'Read', counts: 'pages', icon: 'book-open', area: 'mind' },
    { name: 'Drink enough water', counts: 'water_ml', icon: 'glass-water', area: 'body' },
    { name: 'Gym', times_per_week: 3, icon: 'dumbbell', area: 'body' },
    { name: 'Meditate', counts: 'calm_min', icon: 'flower-2', area: 'mind' },
    { name: 'Make the bed', icon: 'bed-double', area: 'home' },
  ],
  supplements: [
    { name: 'Vitamin D', look: { shape: 'softgel', color: 'yellow' } },
    { name: 'Omega-3', look: { shape: 'softgel', color: 'orange' } },
    { name: 'Magnesium', look: { shape: 'tablet', color: 'white' } },
    { name: 'Creatine', look: { shape: 'powder', color: 'white' } },
    { name: 'Multivitamin', look: { shape: 'capsule', color: 'green' } },
  ],
  quit: [{ name: 'Sugar-free' }, { name: 'Smoke-free' }, { name: 'No alcohol' }, { name: 'No social media' }],
  food: [{ name: 'Vegetables' }, { name: 'Fruit' }, { name: 'Enough protein' }, { name: 'Cooked at home' }],
  sleep: [{ name: 'No screens in bed' }, { name: 'No late coffee' }, { name: 'Same bedtime' }],
  move: [{ name: 'Take the stairs' }, { name: 'Go outside' }, { name: 'Stretch' }],
  people: [{ name: 'Call family' }, { name: 'Message a friend' }, { name: 'Time together' }],
  calm: [{ name: 'A walk without the phone' }, { name: 'Write it down' }, { name: 'Five slow breaths' }],
}

/** What can be added with one click. It begins on the open day. What is there already, or comes later, is left out. */
export function ideasOf({ rows }: World, place: HabitPlace, day: Day): Offer[] {
  const there = new Set(
    [...rows.habits.values()]
      .filter((habit) => !habit.deleted_at && (habit.end_day === null || day < habit.end_day))
      .map(({ name }) => name.toLowerCase()),
  )
  return IDEAS[place]
    .filter(({ name }) => !there.has(name.toLowerCase()))
    .map(({ area, ...idea }) => ({
      title: idea.name,
      small: idea.times_per_week ? `${idea.times_per_week} a week` : undefined,
      make: (now) => addHabit(now, { ...newAt(place), ...idea, ...(area && { area_id: findArea(now.rows, area)?.id ?? null }), day }),
    }))
}
