import { clockWords, formatDay, isDay, todayOf, understand, type Day, type World } from '@lifemaxxing/core'
import { useNavigate, useRouterState } from '@tanstack/react-router'
import { CornerDownLeft, Plus } from 'lucide-react'
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { HabitSheet } from '../cards/HabitSheet.tsx'
import { ProjectSheet } from '../cards/ProjectSheet.tsx'
import { LineSheet } from '../day/LineSheet.tsx'
import { useWriteDown } from '../day/useWriteDown.ts'
import { useFocusActs } from '../focus/useFocusActs.ts'
import { Dialog } from '../parts/Layer.tsx'
import { usePlannerState } from '../planner/usePlanner.ts'
import { useWorld } from '../planner/useWorld.ts'
import { SOURCES, type Found, type Go } from './sources.ts'

const MOST_LINES = 3
/** These pages have a place for what has no day: the tray, and the inbox. */
const HAS_LOOSE: ReadonlySet<string> = new Set(['/week', '/tasks'])

/** An empty place in the week that was clicked. */
export interface Slot {
  day: Day
  /** Null is above the hours, where things have no time. */
  start_min: number | null
}

export interface FindBoxProps {
  path: string
  open: boolean
  /** Another one for every time it opens. */
  turn: number
  /** Then it only adds something there. */
  slot: Slot | null
  onClose: () => void
}

/** What is open on top of the page after something was picked. */
type Opened = { kind: 'item' | 'habit' | 'project'; id: string } | null

export function FindBox({ path, open, turn, slot, onClose }: FindBoxProps) {
  const world = useWorld()
  const today = todayOf(world)
  const navigate = useNavigate()
  const { start } = useFocusActs()
  const [opened, setOpened] = useState<Opened>(null)
  /** What is typed on Today is about the day that is open there. */
  const shown = useRouterState({ select: ({ location }) => (location.search as { day?: unknown }).day })
  const pageDay = path === '/' && typeof shown === 'string' && isDay(shown) ? shown : today

  // Only when the box is gone and the page has the keys again. So they go back there when the sheet closes too.
  const show = (kind: NonNullable<Opened>['kind']) => (id: string) => requestAnimationFrame(() => setOpened({ kind, id }))
  const go: Go = {
    toPage: (to) => void navigate({ to }),
    toDay: (to) => void navigate({ to: '/', search: to === today ? {} : { day: to } }),
    openItem: show('item'),
    openHabit: show('habit'),
    openProject: show('project'),
    openNote: (note) => void navigate({ to: '/notes', search: { note } }),
    startFocus: () => start({ item_id: null, says: true }),
  }
  const idOf = (kind: NonNullable<Opened>['kind']) => (opened?.kind === kind ? opened.id : null)
  const close = () => setOpened(null)
  const habit = idOf('habit')
  const target = useMemo(() => (habit === null ? null : { id: habit }), [habit])

  return (
    <>
      <Dialog open={open} onClose={onClose} title={slot ? formatDay(slot.day) : 'Find or add'}>
        {/* It begins empty, also when the last one is still on its way out. */}
        <Search key={turn} world={world} day={slot?.day ?? pageDay} loose={!slot && HAS_LOOSE.has(path)} slot={slot} go={go} onClose={onClose} />
      </Dialog>
      <LineSheet world={world} id={idOf('item')} onClose={close} />
      <HabitSheet world={world} day={today} today={today} open={target} onClose={close} />
      <ProjectSheet world={world} id={idOf('project')} onClose={close} />
    </>
  )
}

interface Option extends Omit<Found, 'title' | 'pick'> {
  lines: readonly string[]
  run: () => void
}

interface SearchProps {
  world: World
  day: Day
  loose: boolean
  slot: Slot | null
  go: Go
  onClose: () => void
}

/** The keys stay in the field. Up and down go through what was found, and Enter takes it. */
function Search({ world, day, loose, slot, go, onClose }: SearchProps) {
  const isThere = usePlannerState(({ rows }) => rows !== null)
  const write = useWriteDown()
  const id = useId()
  // The time of the slot stands there already, and what is typed goes before it.
  const [text, setText] = useState(slot && slot.start_min !== null ? ` ${clockWords(world.rows, slot.start_min)}` : '')
  const [at, setAt] = useState(0)
  const list = useRef<HTMLDivElement>(null)
  const typed = text.trim()

  // One that was still on its way out can only take the keys when it is all there again.
  const field = useRef<HTMLInputElement>(null)
  useEffect(() => field.current?.focus({ preventScroll: true }), [])
  // Before the first letter can come, or that one would end up behind the others.
  useLayoutEffect(() => {
    if (slot) field.current?.setSelectionRange(0, 0)
  }, [slot])

  const found = useMemo(() => (slot ? [] : SOURCES.map(({ name, find }) => ({ name, all: find(world, typed) }))), [world, typed, slot])
  const meant = useMemo(() => understand(world, { text: typed, day, loose }), [world, typed, day, loose])
  const weekly = useMemo(() => (meant.couldRepeat ? understand(world, { text: `${typed} every week`, day }) : null), [world, typed, day, meant.couldRepeat])

  const groups: { name: string; options: Option[] }[] = found.map(({ name, all }) => ({
    name,
    options: all.map(({ title, pick, ...rest }) => ({
      ...rest,
      lines: [title],
      run() {
        onClose()
        pick(go)
      },
    })),
  }))
  /** What is there already comes first. So Enter only adds something when nothing was found. */
  const add = (key: string, { lines }: { lines: readonly string[] }, words: string): Option => ({
    key,
    icon: Plus,
    lines: lines.length > MOST_LINES ? [...lines.slice(0, MOST_LINES - 1), `and ${lines.length - MOST_LINES + 1} more`] : lines,
    run() {
      if (write({ text: words, day, loose })) onClose()
    },
  })
  if (isThere && meant.lines.length > 0) {
    groups.push({ name: 'Add', options: [add('add', meant, typed), ...(weekly?.lines.length ? [add('weekly', weekly, `${typed} every week`)] : [])] })
  }
  const filled = groups.filter(({ options }) => options.length > 0)
  const options = filled.flatMap((group) => group.options)
  const active = Math.min(at, options.length - 1)

  const goTo = (place: number) => {
    setAt(place)
    list.current?.querySelectorAll('[role="option"]')[place]?.scrollIntoView({ block: 'nearest' })
  }

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.nativeEvent.isComposing) return
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key]
    if (step && options.length > 0) {
      event.preventDefault()
      goTo((active + step + options.length) % options.length)
    } else if (event.key === 'Enter') {
      event.preventDefault()
      options[active]?.run()
    }
  }

  return (
    <div className="find">
      <input
        // oxlint-disable-next-line jsx-a11y/no-autofocus -- it was opened to type something
        autoFocus
        ref={field}
        className="field"
        role="combobox"
        aria-label={slot ? 'Add' : 'Find or add'}
        aria-expanded={options.length > 0}
        aria-controls={`${id}-list`}
        aria-activedescendant={options.length > 0 ? `${id}-${active}` : undefined}
        aria-describedby={`${id}-words`}
        placeholder={slot ? 'Try "gym" or "call mum 20 min"' : 'Try "mum" or "gym every mon 7am"'}
        autoComplete="off"
        spellCheck={false}
        maxLength={2000}
        value={text}
        onChange={(event) => {
          setText(event.target.value)
          goTo(0)
        }}
        onKeyDown={onKeyDown}
      />
      <div ref={list} id={`${id}-list`} role="listbox" aria-label="What was found" className="find-list">
        {filled.map(({ name, options: all }) => (
          <div key={name} role="group" aria-label={name}>
            <h3 aria-hidden="true">{name}</h3>
            {all.map(({ key, icon: Icon, lines, small, run }) => {
              const place = options.findIndex((one) => one.run === run)
              return (
                <button
                  key={key}
                  id={`${id}-${place}`}
                  type="button"
                  role="option"
                  className="find-row"
                  aria-selected={place === active}
                  tabIndex={-1}
                  // Moving and not only being there: the list slides below a mouse that rests.
                  onMouseMove={() => setAt(place)}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={run}
                >
                  <Icon aria-hidden="true" />
                  <span>
                    {/* oxlint-disable-next-line react/no-array-index-key -- the same thing can be there twice */}
                    {lines.map((line, i) => <b key={i}>{line}</b>)}
                  </span>
                  {small && <small>{small}</small>}
                  <CornerDownLeft className="find-enter" aria-hidden="true" />
                </button>
              )
            })}
          </div>
        ))}
        <p id={`${id}-words`} className="find-words" aria-live="polite">
          {options.length > 0 ? null : isThere ? meant.problem : 'Your planner is still loading.'}
        </p>
      </div>
    </div>
  )
}
