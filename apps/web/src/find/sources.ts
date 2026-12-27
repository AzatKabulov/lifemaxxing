import {
  dayNamed, dayWords, editedWords, findHabits, findItems, findProjects, foundWords, formatDay, howWell, noteName, searchNotes, type Day, type World,
} from '@lifemaxxing/core'
import { CalendarDays, Circle, CircleCheck, FolderOpen, SquarePen, Timer, type LucideIcon } from 'lucide-react'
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
  /** On its page. An id that has no note yet begins a new one. */
  openNote: (id: string) => void
  /** With the times that are picked on the card, for no task. */
  startFocus: () => void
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

export const ACTIONS: readonly FindAction[] = [
  { title: 'New note', words: 'write', icon: SquarePen, run: (go) => go.openNote(crypto.randomUUID()) },
  { title: 'Start a focus round', words: 'timer', icon: Timer, run: (go) => go.startFocus() },
]

const MOST_NOTES = 6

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
  // The last ones, because a few letters are soon somewhere in a long text.
  {
    name: 'Notes',
    find: (world, text) =>
      text === ''
        ? []
        : searchNotes(world.rows, text)
            .slice(0, MOST_NOTES)
            .map((note) => ({
              key: note.id,
              title: noteName(note),
              small: note.day ? dayWords(world, note.day) : editedWords(world, note),
              icon: SquarePen,
              pick: (go) => go.openNote(note.id),
            })),
  },
]
