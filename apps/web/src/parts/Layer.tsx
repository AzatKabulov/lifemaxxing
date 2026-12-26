import { X } from 'lucide-react'
import { AnimatePresence, motion, useIsPresent } from 'motion/react'
import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useLessMotion } from '../look/look.ts'
import { FADE, SPRING } from '../look/timing.ts'
import { RoundButton } from './Button.tsx'
import { hush } from './messages.ts'

// Open sheets and dialogs, the newest last. Only the newest one listens, everything below ignores mouse and keys.
// This goes straight to the page and not through React: closing and waking up the page below are one step,
// so the very next click counts and the focus can go back at once.
const layers: HTMLElement[] = []
let ground: HTMLElement | null = null

function settle() {
  if (ground) ground.inert = layers.length > 0
  for (const [i, layer] of layers.entries()) layer.inert = i < layers.length - 1
}

/** True while a sheet or a dialog is open. */
export const isCovered = (): boolean => layers.length > 0

/** The app itself, which lies below every sheet and dialog. */
export function setGround(element: HTMLElement | null): void {
  ground = element
  settle()
}

function putOnTop(layer: HTMLElement): () => void {
  layers.push(layer)
  settle()
  return () => {
    layers.splice(layers.indexOf(layer), 1)
    layer.inert = true
    settle()
  }
}

interface LayerProps {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
  /** Buttons that stay visible at the bottom. */
  actions?: ReactNode
}

interface PanelProps extends Omit<LayerProps, 'open'> {
  side: boolean
}

function Panel({ side, title, onClose, children, actions }: PanelProps) {
  const heading = useId()
  const less = useLessMotion()
  const root = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  // Closing counts from the first moment, not from the end of the fade: the page below can be clicked at once.
  const present = useIsPresent()
  const [before, setBefore] = useState(() => document.activeElement)
  // While it still fades it can open again for something else. Then the keys go back to what has opened it last.
  const [wasPresent, setWasPresent] = useState(present)
  if (present !== wasPresent) {
    setWasPresent(present)
    if (present) setBefore(document.activeElement)
  }

  useLayoutEffect(() => {
    const layer = root.current
    if (!present || !layer) return
    const remove = putOnTop(layer)
    // An old message belongs to the page below. On a phone it would lie over the buttons of this one.
    hush()
    // A field that wants the focus already has it by now.
    if (!layer.contains(document.activeElement)) panel.current?.focus({ preventScroll: true })
    return () => {
      // If the focus is somewhere else by now, it stays there.
      const giveBack = layer.contains(document.activeElement) || document.activeElement === document.body
      remove()
      if (giveBack && before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true })
    }
  }, [present, before])

  // Also before the first paint, so Esc works from the first moment.
  useLayoutEffect(() => {
    if (!present) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || layers.at(-1) !== root.current) return
      event.preventDefault()
      onClose()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [present, onClose])

  const away = less ? { opacity: 0 } : side ? { opacity: 0, x: 80 } : { opacity: 0, y: 16, scale: 0.97 }
  return (
    <div ref={root} className={`fixed inset-0 z-40 grid ${side ? 'justify-items-end p-4' : 'place-items-center p-7'}`}>
      <motion.div
        className="shade"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={FADE}
        // The second click of a double click belongs to the one that has opened it.
        onClick={({ detail }) => detail < 2 && onClose()}
      />
      <motion.div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={heading}
        tabIndex={-1}
        className={`panel flex min-h-0 flex-col outline-none ${side ? 'h-full w-full max-w-[32rem] rounded-card' : 'max-h-full w-full max-w-[36rem] rounded-card'}`}
        initial={away}
        animate={{ opacity: 1, x: 0, y: 0, scale: 1 }}
        exit={{ ...away, transition: FADE }}
        transition={less ? FADE : { ...SPRING.soft, opacity: FADE }}
      >
        <header className="flex items-center gap-4 px-7 pt-6 pb-3">
          <h2 id={heading} className="text-2xl font-medium">
            {title}
          </h2>
          <RoundButton label="Close" className="ml-auto" onClick={onClose}>
            <X className="size-5" />
          </RoundButton>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-7 pt-1 pb-6">{children}</div>
        {actions && <footer className="flex flex-wrap items-center gap-3 border-t border-line px-7 py-5">{actions}</footer>}
      </motion.div>
    </div>
  )
}

function Layer({ open, side, ...panel }: LayerProps & { side: boolean }) {
  return createPortal(<AnimatePresence>{open && <Panel side={side} {...panel} />}</AnimatePresence>, document.body)
}

/** Slides in from the right, to change something without leaving the page. */
export const Sheet = (props: LayerProps) => <Layer side {...props} />

/** In the middle, for one question or a few steps. */
export const Dialog = (props: LayerProps) => <Layer side={false} {...props} />
