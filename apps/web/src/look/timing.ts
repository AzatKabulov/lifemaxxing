/** The springs and times of section 8 in docs/DESIGN.md. look/timing.css has the same times for CSS. */
export const SPRING = {
  snap: { type: 'spring', stiffness: 520, damping: 38 },
  soft: { type: 'spring', stiffness: 260, damping: 28 },
  bounce: { type: 'spring', stiffness: 420, damping: 20 },
} as const

export const QUICK = { duration: 0.18, ease: [0.2, 0, 0, 1] } as const
export const FADE = { duration: 0.12, ease: 'linear' } as const
/** Things that go away are half gone at once, so they never stand in the way of what comes. */
export const LEAVE = { duration: 0.12, ease: [0.23, 1, 0.32, 1] } as const

/** A second click within this time takes a tick back, before the line folds away. */
export const TICK_WAIT = 350
