import { CARDS, type CardKey } from '@lifemaxxing/core'
import {
  BookOpen,
  CalendarCheck,
  Droplet,
  Dumbbell,
  FolderKanban,
  Heart,
  Layers,
  Moon,
  Pill,
  Quote,
  ShieldCheck,
  Wind,
  type LucideIcon,
} from 'lucide-react'

/** The icon of each card, the same one on Today and on Edit. */
export const CARD_ICONS: Record<CardKey, LucideIcon> = {
  quick_tasks: Layers,
  food: Droplet,
  sleep: Moon,
  quit: ShieldCheck,
  move: Dumbbell,
  supplements: Pill,
  habits: CalendarCheck,
  reading: BookOpen,
  people: Heart,
  calm: Wind,
  projects: FolderKanban,
  quote: Quote,
}

export const cardName = (key: CardKey): string => CARDS.find((card) => card.key === key)!.name
