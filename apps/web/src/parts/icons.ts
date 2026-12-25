import {
  Book,
  Brain,
  Briefcase,
  Camera,
  Circle,
  Code,
  createLucideIcon,
  Dumbbell,
  Folder,
  Gift,
  Hammer,
  Heart,
  House,
  Music,
  Palette,
  Plane,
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
  book: Book,
  brain: Brain,
  briefcase: Briefcase,
  camera: Camera,
  code: Code,
  dumbbell: Dumbbell,
  folder: Folder,
  gift: Gift,
  hammer: Hammer,
  heart: Heart,
  house: House,
  music: Music,
  palette: Palette,
  plane: Plane,
  smile: Smile,
  sprout: Sprout,
  wallet: Wallet,
}
export const iconNamed = (name: string): LucideIcon => ICONS[name] ?? Circle
