import { AREAS, isDay, type Day } from '@lifemaxxing/core'
import { createRootRoute, createRoute, createRouter, lazyRouteComponent, type RouteComponent } from '@tanstack/react-router'
import { MePage } from './pages/MePage.tsx'
import { SoonPage } from './pages/SoonPage.tsx'
import { TodayPage } from './pages/TodayPage.tsx'
import { Shell } from './shell/Shell.tsx'

const root = createRootRoute({ component: Shell })

const page = <const Path extends string>(path: Path, component: RouteComponent) =>
  createRoute({ getParentRoute: () => root, path, component })

/** The shape of the ids that the database takes. */
const ID = /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/

/** "/?day=2027-03-10" opens another day than today. Nonsense has to be taken out by name, or the router keeps it. */
const today = createRoute({
  getParentRoute: () => root,
  path: '/',
  component: TodayPage,
  validateSearch: ({ day }: Record<string, unknown>): { day?: Day | undefined } => ({
    day: typeof day === 'string' && isDay(day) ? day : undefined,
  }),
})

export interface WeekSearch {
  day?: Day | undefined
  view?: 'month' | undefined
  areas?: string | undefined
}

/** "/week?day=2027-03-10" opens the week with that day, "&view=month" its month, and "&areas=body,mind" shows only these. */
const week = createRoute({
  getParentRoute: () => root,
  path: '/week',
  component: lazyRouteComponent(() => import('./pages/WeekPage.tsx'), 'WeekPage'),
  validateSearch: ({ day, view, areas }: Record<string, unknown>): WeekSearch => ({
    day: typeof day === 'string' && isDay(day) ? day : undefined,
    view: view === 'month' ? view : undefined,
    areas: typeof areas === 'string' ? AREAS.flatMap(({ key }) => (areas.split(',').includes(key) ? key : [])).join() || undefined : undefined,
  }),
})

/** "/notes?note=<id>" opens that note, or a new one when there is none with this id. `day` is the day a new one is for. */
const notes = createRoute({
  getParentRoute: () => root,
  path: '/notes',
  component: lazyRouteComponent(() => import('./pages/NotesPage.tsx'), 'NotesPage'),
  validateSearch: ({ note, day }: Record<string, unknown>): { note?: string | undefined; day?: Day | undefined } => ({
    note: typeof note === 'string' && ID.test(note) ? note : undefined,
    day: typeof day === 'string' && isDay(day) ? day : undefined,
  }),
})

const soon = (title: string, phase: string, words: string): RouteComponent =>
  function Soon() {
    return <SoonPage title={title} phase={phase} words={words} />
  }

/** "/tasks?list=today", or the id of a project. Without it the inbox is open. */
const tasks = createRoute({
  getParentRoute: () => root,
  path: '/tasks',
  component: lazyRouteComponent(() => import('./pages/TasksPage.tsx'), 'TasksPage'),
  validateSearch: ({ list }: Record<string, unknown>): { list?: string | undefined } => ({
    list: typeof list === 'string' && list !== 'inbox' ? list : undefined,
  }),
})

const pages = [
  today,
  week,
  tasks,
  page('/goals', soon('Goals', 'Phase 3', 'Your top 10 for the year, the life wheel, your habits and 365 dots, one for each day.')),
  notes,
  page('/coaches', soon('Coaches', 'Phase 4', 'Four coaches for sleep, food, movement and planning. They look at your real numbers.')),
  // Rarely opened, so the first page doesn't wait for it.
  page('/edit', lazyRouteComponent(() => import('./pages/EditPage.tsx'), 'EditPage')),
  page('/me', MePage),
]

// The page with every part in every color is only for us. The real site doesn't have it.
const PARTS = import.meta.env.MODE !== 'production'
const partsPage = page('/parts', PARTS ? lazyRouteComponent(() => import('./pages/PartsPage.tsx'), 'PartsPage') : TodayPage)

// Loaded a little later than the first page, so a note can also be opened and written when the connection is gone by then.
window.addEventListener('load', () => setTimeout(() => void import('./pages/NotesPage.tsx').catch(() => undefined), 3000), { once: true })

export const router = createRouter({ routeTree: root.addChildren(PARTS ? [...pages, partsPage] : pages) })

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}
