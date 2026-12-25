import { ChevronRight } from 'lucide-react'
import { AnimatePresence, motion, useIsPresent } from 'motion/react'
import { useId, useMemo, useState, type ComponentProps } from 'react'
import { useLessMotion } from '../look/look.ts'
import { FADE, SPRING } from '../look/timing.ts'
import { CheckLine, useLinger, type CheckLineProps } from './CheckLine.tsx'

export interface Checkable extends Omit<CheckLineProps, 'onToggle' | 'onOpen'> {
  id: string
}

/** A line of a list. When one leaves, it sinks a little and fades, and the others slide into its place. */
export function SlidingLine(props: ComponentProps<typeof motion.li>) {
  const less = useLessMotion()
  // A line that is on its way out can't be clicked any more, and it doesn't cover what comes.
  const isThere = useIsPresent()
  return (
    <motion.li
      layout={less ? false : 'position'}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1, transition: FADE }}
      exit={{ opacity: 0, y: less ? 0 : 14, transition: FADE }}
      transition={{ layout: SPRING.snap }}
      inert={!isThere}
      {...props}
    />
  )
}

interface CheckListProps {
  lines: readonly Checkable[]
  onToggle: (id: string, done: boolean) => void
  onOpen?: (id: string) => void
  /** Shown when there is nothing left to do. */
  empty?: string
}

/** Lines to tick. A ticked line folds away into "Done", and the others slide up. */
export function CheckList({ lines, onToggle, onOpen, empty }: CheckListProps) {
  const [open, setOpen] = useState(false)
  const less = useLessMotion()
  const doneList = useId()
  const waiting = useLinger(useMemo(() => lines.filter((line) => line.done).map((line) => line.id), [lines]))
  const todo = lines.filter((line) => !line.done || waiting.has(line.id))
  const done = lines.filter((line) => line.done && !waiting.has(line.id))

  const row = ({ id, ...line }: Checkable) => (
    <SlidingLine key={id} className="border-b border-line last:border-b-0">
      <CheckLine {...line} onToggle={(next) => onToggle(id, next)} onOpen={onOpen && (() => onOpen(id))} />
    </SlidingLine>
  )

  return (
    <div>
      <ul className="relative">
        <AnimatePresence initial={false} mode="popLayout">
          {todo.map(row)}
        </AnimatePresence>
      </ul>
      {todo.length === 0 && empty && <p className="py-3 text-lg text-soft">{empty}</p>}
      {done.length > 0 && (
        <motion.div layout={less ? false : 'position'} transition={{ layout: SPRING.snap }} className="relative">
          <button
            type="button"
            className="fold"
            aria-expanded={open}
            aria-controls={doneList}
            onClick={() => setOpen(!open)}
          >
            <ChevronRight className="size-5" />
            Done ({done.length})
          </button>
          <ul id={doneList} hidden={!open} className="relative">
            <AnimatePresence initial={false}>{done.map(row)}</AnimatePresence>
          </ul>
        </motion.div>
      )}
    </div>
  )
}
