import { useSyncExternalStore } from 'react'

export interface Message {
  id: number
  text: string
  undo?: () => void
}

let current: Message | null = null
let count = 0
const listeners = new Set<() => void>()

const tellAll = () => {
  for (const tell of listeners) tell()
}

/** Says what just happened, in a few words. A new message takes the place of the old one. */
export function say(text: string, undo?: () => void): void {
  count += 1
  current = { id: count, text, undo }
  tellAll()
}

export function hush(id?: number): void {
  if (!current || (id !== undefined && id !== current.id)) return
  current = null
  tellAll()
}

export const useMessage = (): Message | null =>
  useSyncExternalStore(
    (tell) => {
      listeners.add(tell)
      return () => listeners.delete(tell)
    },
    () => current,
  )
