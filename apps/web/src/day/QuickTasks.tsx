import { addTask, finishItem, quickTasksOf, snoozeItem, todayOf, type Item, type World } from '@lifemaxxxing/core'
import { ArrowLeft, Check, Layers, Plus } from 'lucide-react'
import { animate, AnimatePresence, motion, useIsPresent, useMotionValue, useTransform } from 'motion/react'
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { flushSync } from 'react-dom'
import { pop } from '../look/effects.ts'
import { useLessMotion } from '../look/look.ts'
import { play } from '../look/sounds.ts'
import { FADE, SPRING } from '../look/timing.ts'
import { Button, RoundButton } from '../parts/Button.tsx'
import { Card } from '../parts/Card.tsx'
import { useSwipe } from '../parts/useSwipe.ts'
import { useAct } from '../planner/useAct.ts'
import { LineSheet } from './LineSheet.tsx'
import { useLineActs } from './useLineActs.ts'
import { hasLostFocus } from './useWalk.ts'

type Way = 'done' | 'later'
const SIDE = { done: 1, later: -1 } as const
const KEYS: Record<string, Way | undefined> = { ArrowRight: 'done', ArrowLeft: 'later' }

/** Pulled this far, letting go counts. A quick flick needs less. (px, px/s) */
const FAR = 110
const SLIP = 24
const FAST = 500
/** Out of sight. (px) */
const AWAY = 600
const MOST_CARDS = 3

/** What letting go means: it was pulled far enough or fast enough, and not thrown back at the last moment. */
function wayOf(far: number, speed: number): Way | null {
  const isFast = Math.abs(speed) > FAST
  if (isFast ? Math.abs(far) < SLIP || speed * far < 0 : Math.abs(far) < FAR) return null
  return far > 0 ? 'done' : 'later'
}

/** Where cards went, and how fast they were when they were let go. */
type Sent = ReadonlyMap<string, { way: Way; speed: number }>
const without = (sent: Sent, id: string): Sent => new Map([...sent].filter(([one]) => one !== id))

/** Gives the keys to the card on top, or to "+" when there is none. All cards lie in the same place, so nothing has to scroll. */
const focusTop = (deck: HTMLElement | null, plus: HTMLElement | null) =>
  (deck?.querySelector<HTMLElement>('.quick-card:not([inert])') ?? plus)?.focus({ preventScroll: true })

/** Small things without a time, one after the other. The top card goes to the right when it is done, and to the left for tomorrow. */
export function QuickTasks({ world }: { world: World }) {
  const { tell } = useAct()
  const { remove } = useLineActs()
  const { rows } = world
  const today = todayOf(world)
  const tasks = useMemo(() => quickTasksOf(rows, today), [rows, today])
  const [top] = tasks
  const [sent, setSent] = useState<Sent>(new Map())
  /** The one whose sheet is open. */
  const [opened, setOpened] = useState<string | null>(null)
  /** The button that a pulled card would press. */
  const [lit, setLit] = useState<Way | null>(null)
  /** What stands in the field for a new one. Null while it is closed. */
  const [text, setText] = useState<string | null>(null)
  const deck = useRef<HTMLDivElement>(null)
  const done = useRef<HTMLButtonElement>(null)
  const plus = useRef<HTMLButtonElement>(null)
  const field = useRef<HTMLInputElement>(null)
  const hint = useId()

  /** Takes the top card away. If it had the keys, they go on with the next one. */
  const take = (act: () => void) => {
    const hasKeys = deck.current?.contains(document.activeElement)
    flushSync(act)
    if (hasKeys) focusTop(deck.current, plus.current)
  }
  const send = ({ id, title }: Item, way: Way, speed = 0) => {
    take(() => {
      setSent(new Map(sent).set(id, { way, speed }))
      if (way === 'done') tell(`${title} done`, (now) => finishItem(now, { id }))
      else tell(`${title} comes back tomorrow`, (now) => snoozeItem(now, { id }))
    })
    if (way === 'done') {
      play('tick')
      if (done.current) pop(done.current, '+1')
    }
  }
  const drop = (task: Item) =>
    take(() => {
      setSent(without(sent, task.id))
      remove(task)
    })

  const open = (id: string) => {
    setSent(without(sent, id))
    setOpened(id)
  }
  // The card can be gone when its sheet closes: removed, or planned for a day.
  const wasOpen = useRef(false)
  useEffect(() => {
    if (opened === null && wasOpen.current && hasLostFocus()) focusTop(deck.current, plus.current)
    wasOpen.current = opened !== null
  }, [opened, deck, plus])

  const add = () => {
    const title = text?.trim()
    if (title && tell(`${title} added`, (now) => addTask(now, { title }))) setText('')
  }
  const close = () => {
    setText(null)
    plus.current?.focus()
  }
  const onPlus = () => {
    if (text === '') return close()
    if (text === null) flushSync(() => setText(''))
    else add()
    field.current?.focus()
  }

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.nativeEvent.isComposing || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return
    if (event.target === field.current) {
      if (event.key === 'Enter') add()
      else if (event.key === 'Escape') close()
      return
    }
    const way = KEYS[event.key]
    const isDelete = event.key === 'Delete' && deck.current?.contains(event.target as Node)
    if (!top || (!way && !isDelete)) return
    event.preventDefault()
    // Holding the key would go on with the next one.
    if (event.repeat) return
    if (way) send(top, way)
    else drop(top)
  }

  const button = (way: Way) => ({
    'aria-label': `${way === 'done' ? 'Done' : 'Later'}: ${top?.title ?? 'no quick task'}`,
    'aria-disabled': !top,
    'data-lit': lit === way ? '' : undefined,
    onClick: () => top && send(top, way),
  })

  return (
    <>
      <Card label="Quick tasks" className="quick">
        {/* oxlint-disable-next-line jsx-a11y/no-static-element-interactions -- it only hears what the buttons inside it hear */}
        <div onKeyDown={onKeyDown}>
          <header className="card-head quick-head">
            <div>
              <Layers className="size-6" />
              <span aria-hidden="true">Quick tasks</span>
              {top && <small>{tasks.length}</small>}
            </div>
            {text === null ? (
              <p id={hint}>{top && 'right is done, left is later'}</p>
            ) : (
              <input
                ref={field}
                className="field"
                aria-label="New quick task"
                placeholder="Type it here"
                enterKeyHint="done"
                autoComplete="off"
                maxLength={300}
                value={text}
                onChange={(event) => setText(event.target.value)}
                onBlur={(event) => {
                  if (!text && event.relatedTarget !== plus.current) setText(null)
                }}
              />
            )}
            <RoundButton ref={plus} label="New quick task" aria-expanded={text !== null} onClick={onPlus}>
              <Plus className="size-4.5" />
            </RoundButton>
          </header>
          <div className="quick-row">
            <Button {...button('later')}>
              <ArrowLeft className="size-5" /> Later
            </Button>
            <div ref={deck} className="quick-deck" data-lit={lit ?? undefined}>
              {!top && (
                <div className="quick-clear">
                  <b>All clear</b>
                  <p>Small things without a time wait here.</p>
                </div>
              )}
              <AnimatePresence initial={false} custom={sent}>
                {tasks.slice(0, MOST_CARDS).map((task, place) => (
                  <QuickCard
                    key={task.id}
                    task={task}
                    place={place}
                    hint={hint}
                    sent={sent}
                    onPull={setLit}
                    onSend={(way, speed) => send(task, way, speed)}
                    onOpen={() => open(task.id)}
                  />
                ))}
              </AnimatePresence>
            </div>
            <Button ref={done} {...button('done')}>
              Done <Check className="size-5" />
            </Button>
          </div>
        </div>
      </Card>
      <LineSheet world={world} id={opened} onClose={() => setOpened(null)} />
    </>
  )
}

interface QuickCardProps {
  task: Item
  /** The top one is 0. */
  place: number
  /** The id of the words that say what to do with it. */
  hint: string
  sent: Sent
  onPull: (to: Way | null) => void
  onSend: (way: Way, speed: number) => void
  onOpen: () => void
}

const stacked = (place: number) => ({ y: `${place * 0.625}rem`, scale: 1 - place * 0.05 })

/** It follows the hand and tilts, and when it is let go it flies on with its speed or jumps back. */
function QuickCard({ task, place, hint, sent, onPull, onSend, onOpen }: QuickCardProps) {
  const less = useLessMotion()
  const isThere = useIsPresent()
  const isTop = isThere && place === 0
  const x = useMotionValue(0)
  const tilt = useTransform(x, [-AWAY, AWAY], less ? [0, 0] : [-16, 16])

  const onPointerDown = useSwipe(x, isTop, {
    pull: (far) => onPull(wayOf(far, 0)),
    letGo: (far, speed) => {
      onPull(null)
      const way = wayOf(far, speed)
      if (way) onSend(way, speed)
      // It can also have been sent away with a key, or by another tab.
      else if (isThere) animate(x, 0, less ? FADE : { ...SPRING.bounce, velocity: speed })
    },
  })

  const from = sent.get(task.id)
  return (
    <motion.button
      type="button"
      className="quick-card"
      data-gone={isThere ? undefined : ''}
      inert={!isTop}
      aria-describedby={hint}
      aria-keyshortcuts="ArrowRight ArrowLeft Delete"
      onPointerDown={onPointerDown}
      onClick={onOpen}
      style={{ x, rotate: tilt, zIndex: isThere ? MOST_CARDS - place : MOST_CARDS + 1 }}
      initial={{ opacity: 0, x: from && !less ? SIDE[from.way] * AWAY : 0, ...stacked(place + 1) }}
      animate={{ opacity: 1, x: 0, ...stacked(place) }}
      transition={less ? FADE : { ...SPRING.snap, x: SPRING.soft, opacity: FADE }}
      custom={sent}
      variants={{
        gone: (all: Sent) => {
          const to = all.get(task.id)
          if (!to || less) return { opacity: 0, transition: FADE }
          return { opacity: 0, x: SIDE[to.way] * AWAY, transition: { x: { ...SPRING.soft, velocity: to.speed }, opacity: { duration: 0.24 } } }
        },
      }}
      exit="gone"
    >
      <span>{task.title}</span>
    </motion.button>
  )
}
