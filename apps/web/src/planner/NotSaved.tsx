import { usePlanner, usePlannerState } from './usePlanner.ts'

/** One failed try is nothing special. After the third one the owner should know. */
const MANY = 3

/** Shows up when saving doesn't work for a while, and goes away by itself. */
export function NotSaved() {
  const { wake } = usePlanner()
  const isLate = usePlannerState(({ waiting, failed }) => waiting > 0 && failed >= MANY)
  const isKept = usePlannerState(({ kept }) => kept)
  const words = isKept
    ? 'It is safe on this laptop and gets saved as soon as there is a connection. Click to try now.'
    : 'Keep this page open until there is a connection. Click to try now.'
  return (
    <div aria-live="polite">
      {isLate && (
        <button type="button" className="chip not-saved" data-tone="warm" title={words} onClick={wake}>
          Not saved yet
        </button>
      )}
    </div>
  )
}
