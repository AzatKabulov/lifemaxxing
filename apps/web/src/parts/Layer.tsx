import { X } from 'lucide-react'
import { AnimatePresence, motion, useIsPresent } from 'motion/react'
import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent as KeyPress, type ReactNode } from 'react'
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

type Kind = 'side' | 'middle' | 'wide'

/** Never wider than the window, however long a word is. */
const ROOT: Record<Kind, string> = {
  side: 'grid-cols-1 justify-items-end p-4',
  middle: 'grid-cols-1 place-items-center p-7',
  wide: 'grid-cols-1 place-items-center sm:p-7',
}
const PANEL: Record<Kind, string> = {
  side: 'h-full w-full max-w-[32rem] rounded-card',
  middle: 'max-h-full w-full max-w-[36rem] rounded-card',
  // The whole screen of a phone. It always has the same height, so its buttons never move.
  wide: 'h-full w-full max-w-[46rem] sm:h-[min(44rem,100%)] sm:rounded-card',
}

interface PanelProps extends Omit<LayerProps, 'open'> {
  kind: Kind
}

function Panel({ kind, title, onClose, children, actions }: PanelProps) {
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
      // The button that has opened a wide one is often gone when it closes. Then the keys go on in the page.
      if (!giveBack || kind !== 'wide') return
      requestAnimationFrame(() => {
        if (document.activeElement === document.body && !isCovered()) ground?.querySelector('main')?.focus({ preventScroll: true })
      })
    }
  }, [present, before, kind])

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

  /** Where Enter was pressed. */
  const pressedIn = useRef<EventTarget | null>(null)
  /**
   * A held key presses again and again. The one that has opened this would send its form at once, and it would be gone
   * before it was seen. Only in a long field a held Enter goes on, for more new lines, and only when it was pressed there.
   */
  const onKeyDownCapture = (event: KeyPress) => {
    if (event.key !== 'Enter') return
    if (!event.repeat) pressedIn.current = event.target
    else if (event.target !== pressedIn.current || !(event.target instanceof HTMLTextAreaElement)) event.preventDefault()
  }

  const away = less ? { opacity: 0 } : kind === 'side' ? { opacity: 0, x: 80 } : { opacity: 0, y: 16, scale: 0.97 }
  return (
    <div ref={root} className={`fixed inset-0 z-40 grid ${ROOT[kind]}`} onKeyDownCapture={onKeyDownCapture}>
      <motion.div
        className="shade"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={FADE}
        // A wide one can open by itself, so a click beside it may have been meant for the page.
        // The second click of a double click belongs to the one that has opened it.
        onClick={({ detail }) => kind !== 'wide' && detail < 2 && onClose()}
        // It stays open then, so the keys stay in it too. In the others the click closes, and a field saves when it is left.
        onMouseDown={(event) => kind === 'wide' && event.preventDefault()}
      />
      <motion.div
        ref={panel}
        role="dialog"
        aria-modal="true"
        {...(kind === 'wide' ? { 'aria-label': title } : { 'aria-labelledby': heading })}
        tabIndex={-1}
        className={`panel flex min-h-0 flex-col outline-none ${PANEL[kind]}`}
        initial={away}
        animate={{ opacity: 1, x: 0, y: 0, scale: 1 }}
        exit={{ ...away, transition: FADE }}
        transition={less ? FADE : { ...SPRING.soft, opacity: FADE }}
      >
        {kind === 'wide' ? (
          children
        ) : (
          <>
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
          </>
        )}
      </motion.div>
    </div>
  )
}

function Layer({ open, ...panel }: LayerProps & { kind: Kind }) {
  return createPortal(<AnimatePresence>{open && <Panel {...panel} />}</AnimatePresence>, document.body)
}

/** Slides in from the right, to change something without leaving the page. */
export const Sheet = (props: LayerProps) => <Layer kind="side" {...props} />

/** In the middle, for one question or a few steps. */
export const Dialog = (props: LayerProps) => <Layer kind="middle" {...props} />

/** For something with several steps. It brings its own head and buttons, and only they close it. */
export const Wide = (props: Omit<LayerProps, 'actions'>) => <Layer kind="wide" {...props} />
