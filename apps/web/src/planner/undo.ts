import type { Store } from '@lifemaxxxing/data'
import { say } from '../parts/messages.ts'

/** In a text field, Ctrl+Z belongs to the text. */
const isTyping = (target: EventTarget | null) => target instanceof HTMLElement && target.matches('input, textarea, select, [contenteditable]')

const isUndo = ({ key, ctrlKey, metaKey, shiftKey, altKey }: KeyboardEvent) =>
  key.toLowerCase() === 'z' && (ctrlKey || metaKey) && !shiftKey && !altKey

/** Ctrl+Z takes back the last step and says which one it was. */
export function undoWithKeys(store: Store, event: KeyboardEvent): void {
  if (!isUndo(event) || event.defaultPrevented || isTyping(event.target)) return
  event.preventDefault()
  const words = store.undo()
  say(words === null ? 'There is nothing left to undo.' : `Undone: ${words}`)
}
