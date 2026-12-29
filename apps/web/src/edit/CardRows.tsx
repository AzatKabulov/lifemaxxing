import { isAlone, resetCards, type CardRow, type World } from '@lifemaxxxing/core'
import { GripVertical, RotateCcw } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import type { KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { drawnCards } from '../cards/CardGrid.tsx'
import { CARD_ICONS, cardName } from '../cards/icons.ts'
import { lineOf, useWalk } from '../day/useWalk.ts'
import { lessMotion } from '../look/look.ts'
import { SPRING } from '../look/timing.ts'
import { Button } from '../parts/Button.tsx'
import { SlidingLine } from '../parts/CheckList.tsx'
import { restOf } from '../parts/useDrag.ts'
import { usePicked } from '../parts/usePicked.ts'
import type { CardActs } from './useCardActs.ts'
import type { useCardDrag } from './useCardDrag.ts'

type Size = CardRow['size']
const SIZES: readonly { key: Size; name: string }[] = [
  { key: 'small', name: 'Small' },
  { key: 'wide', name: 'Wide' },
]

/** So much is kept free above and below a row that was moved with the keys. The message has room there. (px) */
const FREE = 96

/** Scrolls until a row can be seen in its new place. It still slides there, so its place at rest is what counts. */
function follow(row: HTMLElement) {
  const page = row.closest('.page')
  if (!page) return
  const { top, bottom } = page.getBoundingClientRect()
  const above = restOf(row).top - FREE - top
  const below = above + row.offsetHeight + 2 * FREE - (bottom - top)
  const way = above < 0 ? above : Math.max(0, below)
  if (way !== 0) page.scrollTo({ top: page.scrollTop + way, behavior: lessMotion() ? 'auto' : 'smooth' })
}

/** Small or wide. The arrow keys belong to the whole row, so this is no stop for Tab. */
function SizePick({ name, size, onPick }: { name: string; size: Size; onPick: (size: Size) => void }) {
  const { list, shape } = usePicked<HTMLDivElement>(size)
  return (
    <div ref={list} className="pills edit-sizes" role="radiogroup" aria-label={`Size of ${name}`}>
      {SIZES.map(({ key, name: word }) => (
        <button
          key={key}
          type="button"
          role="radio"
          className="pill"
          data-key={key}
          aria-checked={key === size}
          tabIndex={-1}
          onClick={() => onPick(key)}
        >
          {word}
        </button>
      ))}
      <div ref={shape} className="picked pills edit-sizes pills-picked" aria-hidden="true">
        {SIZES.map(({ key, name: word }) => (
          <span key={key} className="pill">
            {word}
          </span>
        ))}
      </div>
    </div>
  )
}

interface CardRowsProps {
  world: World
  acts: CardActs
  drag: ReturnType<typeof useCardDrag>
}

/**
 * One row for each card of Today: drag it, pick its size, or switch it off.
 * Keys: up and down go from row to row, Space shows or hides, left and right pick the size, Ctrl with up or down moves it.
 */
export function CardRows({ world, acts: { show, size, step, reset }, drag }: CardRowsProps) {
  const { held, x, y, box, seen, onPointerDown } = drag
  const cards = drawnCards(seen)
  const walk = useWalk(box, cards.map(({ key }) => key), [])

  const onKeyDown = (event: KeyboardEvent) => {
    const card = cards.find(({ key }) => key === lineOf(event.target))
    if (!card || event.altKey || event.shiftKey) return
    const { key } = card
    if (event.ctrlKey || event.metaKey) {
      if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
      step(key, event.key === 'ArrowUp' ? -1 : 1)
      // In the next frame the rows are in their new order, and the slide has already measured where they were.
      requestAnimationFrame(() => {
        const moved = box.current?.querySelector<HTMLElement>(`[data-line="${key}"]`)
        if (moved) follow(moved)
      })
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      size(key, event.key === 'ArrowLeft' ? 'small' : 'wide')
    } else if (!walk.go(event.key, key)) return
    event.preventDefault()
  }

  const row = ({ key, visible, size: now }: CardRow, at: number) => {
    const Icon = CARD_ICONS[key]
    const name = cardName(key)
    return (
      <div className="edit-row" data-hidden={!visible || undefined}>
        <GripVertical className="edit-hand" />
        <Icon className="edit-icon" />
        <span className="edit-name">{name}</span>
        {isAlone(key) ? (
          <small className="edit-sizes">Always a full row</small>
        ) : (
          <SizePick name={name} size={now} onPick={(next) => size(key, next)} />
        )}
        <button
          type="button"
          role="switch"
          className="switch"
          aria-label={`${name}, ${at + 1} of ${cards.length}`}
          aria-checked={visible}
          tabIndex={key === walk.stop ? 0 : -1}
          onClick={() => show(key, !visible)}
        />
      </div>
    )
  }
  const inHand = cards.findIndex(({ key }) => key === held?.id)

  return (
    <>
      <p className="mt-1 text-lg text-soft">Drag a card to its place, pick its size, or switch it off.</p>
      <p className="sr-only">
        With the keys: up and down go from card to card, Space shows or hides one, left and right pick its size, and Ctrl with up or down
        moves it.
      </p>
      {/* oxlint-disable-next-line jsx-a11y/no-static-element-interactions -- it only hears what the buttons inside it hear */}
      <div
        ref={box}
        className="edit-rows"
        data-holding={held?.leaves === 'no' || undefined}
        onPointerDown={onPointerDown}
        onKeyDown={onKeyDown}
        onFocus={walk.onFocus}
        onBlur={walk.onBlur}
      >
        <ul aria-label="Cards of Today">
          <AnimatePresence initial={false}>
            {cards.map((card, at) => {
              const isHeld = held?.id === card.key
              return (
                <SlidingLine
                  key={card.key}
                  data-line={card.key}
                  data-held={isHeld ? held.leaves : undefined}
                  transition={{ layout: isHeld ? { duration: 0 } : SPRING.snap }}
                >
                  {row(card, at)}
                </SlidingLine>
              )
            })}
          </AnimatePresence>
        </ul>
      </div>
      <Button className="mt-4" aria-disabled={resetCards(world, {}).length === 0} onClick={reset}>
        <RotateCcw className="size-5" />
        Back to the start order
      </Button>
      {held &&
        inHand >= 0 &&
        createPortal(
          <motion.div
            className="in-hand edit-held"
            data-leaves={held.leaves}
            style={{ x, y, left: held.left, top: held.top, width: held.width }}
            aria-hidden="true"
            inert
          >
            <div style={{ transformOrigin: held.grip }}>{row(cards[inHand]!, inHand)}</div>
          </motion.div>,
          document.body,
        )}
    </>
  )
}
