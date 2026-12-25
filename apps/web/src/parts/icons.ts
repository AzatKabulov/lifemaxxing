import {
  Brain,
  Briefcase,
  Circle,
  createLucideIcon,
  Dumbbell,
  Heart,
  House,
  Smile,
  Sprout,
  Wallet,
  type LucideIcon,
} from 'lucide-react'

/** The sun over the horizon from the approved menu. All other icons come from lucide-react as they are. */
export const TodayIcon = createLucideIcon('today', [
  ['path', { d: 'M12 4v4M5.6 10.6 7 12M18.4 10.6 17 12M2 18h20M16 18a4 4 0 0 0-8 0', key: 'sun' }],
])

/** The icons that rows can name. */
const ICONS: Record<string, LucideIcon> = {
  brain: Brain,
  briefcase: Briefcase,
  dumbbell: Dumbbell,
  heart: Heart,
  house: House,
  smile: Smile,
  sprout: Sprout,
  wallet: Wallet,
}
export const iconNamed = (name: string): LucideIcon => ICONS[name] ?? Circle
