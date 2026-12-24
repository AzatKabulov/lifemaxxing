import {
  Calendar,
  CircleUser,
  ListChecks,
  MessageCircle,
  SlidersHorizontal,
  SquarePen,
  Target,
  type LucideIcon,
} from 'lucide-react'
import { TodayIcon } from '../parts/icons.ts'

export type PagePath = '/' | '/week' | '/tasks' | '/goals' | '/notes' | '/coaches' | '/edit' | '/me'

/** The menu, from top to bottom. */
export const MENU: readonly { path: PagePath; name: string; icon: LucideIcon }[] = [
  { path: '/', name: 'Today', icon: TodayIcon },
  { path: '/week', name: 'My week', icon: Calendar },
  { path: '/tasks', name: 'Tasks', icon: ListChecks },
  { path: '/goals', name: 'Goals', icon: Target },
  { path: '/notes', name: 'Notes', icon: SquarePen },
  { path: '/coaches', name: 'Coaches', icon: MessageCircle },
  { path: '/edit', name: 'Edit', icon: SlidersHorizontal },
  { path: '/me', name: 'Me', icon: CircleUser },
]
