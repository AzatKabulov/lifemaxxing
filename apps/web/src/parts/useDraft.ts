import { useEffect, useRef, useState, type FormEvent } from 'react'

interface Drafting<Fields> {
  /** What is open in the sheet, or null. */
  id: string | null
  /** False as soon as another tab took it away. Then the sheet closes by itself. */
  isThere: boolean
  /** Keeps these fields. `says` is false when nobody can read a message, because the page is hidden. */
  save: (fields: Fields, says: boolean) => void
  onClose: () => void
}

/**
 * For sheets without a save button that could be forgotten. It holds only what the owner touched, so everything else
 * can change in the meantime. Closing the sheet in any way keeps it as one step, and so does leaving the page.
 */
export function useDraft<Fields extends object>({ id, isThere, save, onClose }: Drafting<Fields>) {
  const [draft, setDraft] = useState<{ id: string | null; fields: Partial<Fields> }>({ id: null, fields: {} })
  const fields: Partial<Fields> = draft.id === id ? draft.fields : {}

  const keep = (says: boolean) => {
    if (isThere && Object.keys(fields).length > 0) save(fields as Fields, says)
  }
  /** Closes the sheet without keeping anything, for "Remove". */
  const drop = () => {
    setDraft({ id: null, fields: {} })
    onClose()
  }
  const close = () => {
    keep(true)
    drop()
  }

  const latest = useRef(keep)
  useEffect(() => {
    latest.current = keep
  })
  useEffect(() => {
    const onHide = () => {
      if (document.hidden) latest.current(false)
    }
    document.addEventListener('visibilitychange', onHide)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      latest.current(true)
    }
  }, [])

  // It doesn't come back by itself when that is undone.
  const isGone = id !== null && !isThere
  useEffect(() => {
    if (isGone) onClose()
  }, [isGone, onClose])

  /** OK. A field that can't be read gets the focus instead. */
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const unclear = event.currentTarget.querySelector<HTMLElement>('[aria-invalid="true"]')
    if (unclear) unclear.focus()
    else close()
  }

  return { fields, setFields: (next: Partial<Fields>) => setDraft({ id, fields: next }), close, drop, onSubmit }
}
