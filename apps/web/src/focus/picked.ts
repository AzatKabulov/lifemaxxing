import { presetsOf, usualPreset, type FocusPreset, type Tables } from '@lifemaxxing/core'
import { useSyncExternalStore } from 'react'

// Which times are picked on the card. They count for every start, also from a line, on Tasks and with Ctrl+K.

/** The id of a preset. Undefined: nothing was picked yet, so it goes on like the last round. */
let picked: string | undefined
const listeners = new Set<() => void>()

export function pickPreset(id: string): void {
  picked = id
  for (const tell of listeners) tell()
}

/** The times of the next round. Undefined only when all of them were removed. */
export const nextPreset = (rows: Tables): FocusPreset | undefined => presetsOf(rows).find(({ id }) => id === picked) ?? usualPreset(rows)

function watch(tell: () => void): () => void {
  listeners.add(tell)
  return () => void listeners.delete(tell)
}

export function useNextPreset(rows: Tables): FocusPreset | undefined {
  useSyncExternalStore(watch, () => picked)
  return nextPreset(rows)
}
