import { useImperativeHandle, useLayoutEffect, useRef, type PointerEvent, type Ref } from 'react'
import { startWater, type Basin } from './draw.ts'
import { SHAPE, WIDTH } from './glass.ts'

interface GlassProps {
  /** How much of the goal is in it, 0 to 1. */
  part: number
  /** The glass itself was clicked, at this place on the surface. */
  onTap: (at: number) => void
  ref?: Ref<Pick<Basin, 'pour'>>
}

/** Where the mouse is over the drawing, in its own units. The card can lean, but `offsetX` knows about that. */
const across = ({ nativeEvent, currentTarget }: { nativeEvent: MouseEvent; currentTarget: HTMLElement }) =>
  (nativeEvent.offsetX / currentTarget.clientWidth) * WIDTH

/** The drawn glass of the preview. The water in it is a canvas, so its surface can move. */
export function Glass({ part, onTap, ref }: GlassProps) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const basin = useRef<Basin>(null)
  useLayoutEffect(() => {
    const started = startWater(canvas.current!)
    basin.current = started
    return started.stop
  }, [])
  useLayoutEffect(() => basin.current?.to(part), [part])
  useImperativeHandle(ref, () => ({ pour: (at) => basin.current?.pour(at) }), [])

  const onPointerMove = (event: PointerEvent<HTMLElement>) => {
    if (event.pointerType === 'mouse') basin.current?.move(across(event), (event.movementX / event.currentTarget.clientWidth) * WIDTH)
  }

  return (
    // "+ glass" does the same for the keys and for screen readers.
    <button
      type="button"
      className="glass"
      aria-label="Pour a glass"
      tabIndex={-1}
      onClick={(event) => onTap(basin.current?.placeOf(across(event)) ?? 0.5)}
      onPointerMove={onPointerMove}
    >
      <canvas ref={canvas} />
      <svg viewBox="0 0 118 178" aria-hidden="true">
        <rect x="20" y="14" width="9" height="140" rx="4" fill="rgb(255 255 255 / 0.35)" transform="rotate(-4 24 80)" />
        <path d={SHAPE} fill="none" stroke="rgb(255 255 255 / 0.85)" strokeWidth="2.4" />
        <ellipse cx="59" cy="10" rx="51" ry="6" fill="rgb(255 255 255 / 0.16)" stroke="rgb(255 255 255 / 0.85)" strokeWidth="2" />
      </svg>
    </button>
  )
}
