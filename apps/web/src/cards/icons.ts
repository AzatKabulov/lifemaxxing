import { CARDS, type CardKey } from '@lifemaxxing/core'
import {
  BookOpen,
  Droplet,
  FolderOpen,
  Footprints,
  Heart,
  Layers,
  ListChecks,
  Moon,
  Pill,
  Quote,
  ShieldCheck,
  Timer,
  Wind,
  type LucideIcon,
} from 'lucide-react'

/** The icon of each card, the same one on Today and on Edit. */
export const CARD_ICONS: Record<CardKey, LucideIcon> = {
  quick_tasks: Layers,
  focus: Timer,
  food: Droplet,
  sleep: Moon,
  quit: ShieldCheck,
  move: Footprints,
  supplements: Pill,
  habits: ListChecks,
  reading: BookOpen,
  people: Heart,
  calm: Wind,
  projects: FolderOpen,
  quote: Quote,
}

export const cardName = (key: CardKey): string => CARDS.find((card) => card.key === key)!.name
