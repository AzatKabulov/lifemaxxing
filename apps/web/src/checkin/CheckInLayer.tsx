import { X } from 'lucide-react'
import { AnimatePresence, motion, useIsPresent } from 'motion/react'
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode, type Ref } from 'react'
import { useLessMotion } from '../look/look.ts'
import { FADE, QUICK } from '../look/timing.ts'
import { Button, RoundButton } from '../parts/Button.tsx'
import { undoWithKeys } from '../planner/undo.ts'
import { usePlanner } from '../planner/usePlanner.ts'

export interface CheckInStep {
  key: string
  /** The question, as a title. */
  question: string
  /** The main button says "Next" from then on, and not "Skip". */
  isAnswered: boolean
  /** What the main button says instead. */
  next?: string
  /** Quick clicks and keys that were meant for the steps before don't end it. */
  holds?: boolean
  /** What a screen reader says when it comes to a step without anything to answer. */
  says?: string
  content: ReactNode
}

/** A step that holds has to be seen this long before Enter ends it. */
const HOLDS = 500

const BUILD = { ...QUICK, duration: 0.32 }

interface StepBoxProps extends Pick<CheckInStep, 'question' | 'content' | 'says'> {
  place: string
  isBack: boolean
  ref?: Ref<HTMLElement>
}

/** One step. The new one can be used from its first frame, and the old one only fades. */
function StepBox({ question, content, says, place, isBack, ref }: StepBoxProps) {
  const less = useLessMotion()
  const isThere = useIsPresent()
  const box = useRef<HTMLDivElement>(null)
  const id = useId()
  const side = isBack ? -24 : 24

  // Also when it comes back while it still fades out, like after a quick "Back".
  useLayoutEffect(() => {
    if (!isThere) return
    // Never a plain button: Enter would press it and not go on, and nothing shows which one it is.
    const first = box.current?.querySelector<HTMLElement>('input, textarea, [tabindex="0"], [role="checkbox"]')
    // On a phone, a text field would open the keyboard over half of the step.
    const opensKeys = first?.matches('input, textarea') && isTouched()
    // The ring is for the keys. It doesn't show on a check-in that opens by itself or after a click.
    const usesKeys = document.activeElement?.matches(':focus-visible')
    ;(first && !opensKeys ? first : box.current)?.focus({ preventScroll: true, ...(!usesKeys && { focusVisible: false }) })
  }, [isThere])

  return (
    <motion.section
      ref={ref}
      className="checkin-step"
      aria-labelledby={`${id}-question`}
      aria-describedby={`${id}-place`}
      inert={!isThere}
      initial={{ opacity: 0, x: less ? 0 : side }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, transition: FADE }}
      transition={{ ...BUILD, opacity: FADE }}
    >
      <h3 id={`${id}-question`}>{question}</h3>
      <p id={`${id}-place`} className="sr-only">
        {place}
      </p>
      <div ref={box} tabIndex={-1} className="outline-none" {...(says && { role: 'group', 'aria-label': says })}>
        {content}
      </div>
    </motion.section>
  )
}

const isTouched = () => matchMedia('(pointer: coarse)').matches

/** For these there is Space, so Enter can go on. An answer that was just given would be taken back by it. */
const ANSWERS = '[role="radio"], [role="checkbox"], [aria-pressed="true"]'
/** All other buttons do their own thing with Enter. On a phone it is the only way to a new line. */
const hasOwnEnter = (target: Element) =>
  target.matches('textarea') ? isTouched() : target.matches('button, a') && !target.matches(ANSWERS)

interface CheckInLayerProps {
  title: string
  steps: readonly CheckInStep[]
  /** Where it is. The first one, if this is none of them. */
  step: string | null
  onStep: (key: string) => void
  /** After the last step. */
  onEnd: () => void
  onLeave: () => void
}

/** The frame of both check-ins: dots, one question, "Back" and one main button that never moves. */
export function CheckInLayer({ title, steps, step, onStep, onEnd, onLeave }: CheckInLayerProps) {
  const planner = usePlanner()
  const [isBack, setBack] = useState(false)
  const at = Math.max(0, steps.findIndex(({ key }) => key === step))
  const now = steps[at]!
  const frame = useRef<HTMLDivElement>(null)

  /** When it came to this step. */
  const since = useRef(0)

  /** What was clicked last. It has the focus, but Enter was not meant for it: after an answer it goes on. */
  const clicked = useRef<EventTarget | null>(null)

  // When the button that had the focus is gone, or nothing here could take it, the keys still belong to the check-in.
  useEffect(() => {
    const has = document.activeElement
    if (has !== frame.current && has?.contains(frame.current)) frame.current?.focus({ preventScroll: true })
  })

  const go = (by: 1 | -1) => {
    setBack(by < 0)
    since.current = performance.now()
    const next = steps[at + by]
    if (next) onStep(next.key)
    else if (by > 0) onEnd()
  }
  const onKeyDown = (event: KeyboardEvent) => {
    // Under a layer Ctrl+Z does nothing, but here the changes are made on the layer itself.
    undoWithKeys(planner, event.nativeEvent)
    if (event.defaultPrevented) return
    if (event.key === 'Escape') {
      event.preventDefault()
      return onLeave()
    }
    if (event.key === 'Tab') clicked.current = null
    if (event.key !== 'Enter' || event.shiftKey || event.repeat || event.nativeEvent.isComposing) return
    if (event.target instanceof Element && event.target !== clicked.current && hasOwnEnter(event.target)) return
    event.preventDefault()
    if (!now.holds || performance.now() - since.current > HOLDS) go(1)
  }

  return (
    // oxlint-disable-next-line jsx-a11y/no-static-element-interactions -- it only hears what the parts inside it don't need
    <div
      ref={frame}
      className="checkin outline-none"
      tabIndex={-1}
      onKeyDown={onKeyDown}
      onPointerDown={({ target }) => (clicked.current = target instanceof Element ? target.closest('button') : null)}
    >
      <header>
        <h2>{title}</h2>
        <ol className="checkin-dots" aria-hidden="true">
          {steps.map(({ key }, i) => (
            <li key={key} data-is={i === at ? 'now' : i < at ? 'done' : undefined} />
          ))}
        </ol>
        <RoundButton label="Close" onClick={onLeave}>
          <X className="size-5" />
        </RoundButton>
      </header>
      <div className="checkin-steps">
        <AnimatePresence initial={false} mode="popLayout">
          <StepBox
            key={now.key}
            question={now.question}
            content={now.content}
            says={now.says}
            place={`Step ${at + 1} of ${steps.length}`}
            isBack={isBack}
          />
        </AnimatePresence>
      </div>
      <footer>
        {at > 0 && (
          <Button kind="quiet" onClick={() => go(-1)}>
            Back
          </Button>
        )}
        <Button kind={now.isAnswered || now.next ? 'strong' : 'plain'} className="checkin-next" onClick={({ detail }) => (detail < 2 || !now.holds) && go(1)}>
          {now.next ?? (now.isAnswered ? 'Next' : 'Skip')}
        </Button>
      </footer>
    </div>
  )
}
