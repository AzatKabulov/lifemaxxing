import { isColor, same, type ColorKey } from '@lifemaxxxing/core'
import { useSyncExternalStore } from 'react'

export interface Look {
  color: ColorKey
  sound: boolean
  /** The switch in Me. The setting of the laptop counts too, see `lessMotion()`. */
  lessMotion: boolean
}

// public/look.js reads the same place before the first paint, so the page never flashes in another color.
const PLACE = 'look'
const START: Look = { color: 'phthalo', sound: true, lessMotion: false }

const systemLess = window.matchMedia('(prefers-reduced-motion: reduce)')
const listeners = new Set<() => void>()

function read(): Look {
  try {
    const saved = JSON.parse(localStorage.getItem(PLACE) ?? '{}') as Partial<Look>
    return {
      color: isColor(saved.color) ? saved.color : START.color,
      sound: saved.sound ?? START.sound,
      lessMotion: saved.lessMotion ?? START.lessMotion,
    }
  } catch {
    return START
  }
}

let look = read()

function show() {
  const page = document.documentElement
  // Every value changes at once. Fading twenty of them got stuck halfway in the preview.
  page.dataset.color = look.color
  page.dataset.motion = lessMotion() ? 'less' : 'full'
}

export const getLook = (): Look => look

export const lessMotion = (): boolean => look.lessMotion || systemLess.matches

export function setLook(change: Partial<Look>): void {
  const next = { ...look, ...change }
  if (same(next, look)) return
  look = next
  localStorage.setItem(PLACE, JSON.stringify(look))
  show()
  for (const tell of listeners) tell()
}

export function watchLook(tell: () => void): () => void {
  listeners.add(tell)
  return () => void listeners.delete(tell)
}

systemLess.addEventListener('change', () => {
  show()
  for (const tell of listeners) tell()
})
show()

export const useLook = (): Look => useSyncExternalStore(watchLook, getLook)
export const useLessMotion = (): boolean => useSyncExternalStore(watchLook, lessMotion)
