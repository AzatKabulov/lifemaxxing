import { useEffect } from 'react'

interface GoodThingStepProps {
  text: string
  onText: (text: string) => void
  /** The field was left, or the laptop was closed. */
  onRest: () => void
}

/** One thing that was good today, in the owner's own words. */
export function GoodThingStep({ text, onText, onRest }: GoodThingStepProps) {
  useEffect(() => {
    const onHide = () => document.hidden && onRest()
    document.addEventListener('visibilitychange', onHide)
    return () => document.removeEventListener('visibilitychange', onHide)
  }, [onRest])

  return (
    <>
      <textarea
        rows={4}
        className="field good-thing"
        aria-label="One good thing"
        placeholder="It can be small."
        value={text}
        onChange={(event) => onText(event.target.value)}
        onBlur={onRest}
      />
      <p className="mt-3 text-lg text-soft pointer-coarse:hidden">Shift + Enter starts a new line.</p>
    </>
  )
}
