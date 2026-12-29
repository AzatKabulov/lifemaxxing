import { dayNamed, findHabits, findItems, findProjects, foundWords, formatDay, howWell, type Day, type World } from '@lifemaxxxing/core'
import { CalendarDays, Circle, CircleCheck, FolderOpen, type LucideIcon } from 'lucide-react'
import { habitIcon } from '../cards/habitWords.ts'
import { iconNamed } from '../parts/icons.ts'
import { MENU, type PagePath } from '../shell/pages.ts'

// Everything that Ctrl+K can find or do. This is the one place to add something to it:
// - something new to find, like notes: write a `Source` and put it into SOURCES.
// - something new to do, like "Start a focus round": put a line into ACTIONS.

/** Where a click can lead. The box closes first. */
export interface Go {
  toPage: (path: PagePath) => void
  toDay: (day: Day) => void
  /** These open the same sheet as on their card, on top of the page you are on. */
  openItem: (id: string) => void
  openHabit: (id: string) => void
  openProject: (id: string) => void
}

export interface Found {
  /** Not twice in one source. */
  key: string
  title: string
  /** A few words beside it. */
  small?: string
  icon: LucideIcon
  pick: (go: Go) => void
}

export interface Source {
  /** Stands above what it finds. */
  name: string
  /** The best ones first, and only a few. */
  find: (world: World, text: string) => Found[]
}

/** Something to do that is always there. It also shows while nothing is typed. */
interface FindAction {
  title: string
  /** More words it is found by. */
  words?: string
  icon: LucideIcon
  run: (go: Go) => void
}

export const ACTIONS: readonly FindAction[] = []

const pages: readonly Found[] = MENU.map(({ path, name, icon }) => ({ key: path, title: name, icon, pick: (go) => go.toPage(path) }))
const actions: readonly (Found & { words: string })[] = ACTIONS.map(({ title, words = '', icon, run }) => ({
  key: title,
  title,
  words: `${title} ${words}`,
  icon,
  pick: run,
}))

export const SOURCES: readonly Source[] = [
  { name: 'Do', find: (_, text) => actions.filter(({ words }) => text === '' || howWell(words, text) !== null) },
  {
    name: 'Days',
    find(world, text) {
      const day = dayNamed(world, text)
      return day ? [{ key: day, title: formatDay(day), icon: CalendarDays, pick: (go) => go.toDay(day) }] : []
    },
  },
  {
    name: 'Things to do',
    find: (world, text) =>
      findItems(world, text).map((item) => ({
        key: item.id,
        title: item.title,
        small: foundWords(world, item),
        icon: item.status === 'done' ? CircleCheck : Circle,
        pick: (go) => go.openItem(item.id),
      })),
  },
  {
    name: 'Projects',
    find: (world, text) =>
      findProjects(world, text).map(({ id, name, icon, status }) => ({
        key: id,
        title: name,
        small: status === 'active' ? undefined : status,
        icon: icon ? iconNamed(icon) : FolderOpen,
        pick: (go) => go.openProject(id),
      })),
  },
  {
    name: 'Habits',
    find: (world, text) =>
      findHabits(world, text).map((habit) => ({
        key: habit.id,
        title: habit.name,
        icon: iconNamed(habitIcon(world.rows, habit)),
        pick: (go) => go.openHabit(habit.id),
      })),
  },
  { name: 'Go to', find: (_, text) => pages.filter(({ title }) => text === '' || howWell(title, text) !== null) },
]
