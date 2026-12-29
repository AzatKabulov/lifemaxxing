import { noteError } from '@lifemaxxxing/core'
import type { Store } from '@lifemaxxxing/data'

type Note = Parameters<typeof noteError>[1]

/** More than this in one visit tells us nothing new. */
const MOST = 20

/** Anything can be thrown, not only errors. */
function wordsFor(thrown: unknown): string {
  if (thrown instanceof Error) return `${thrown.name}: ${thrown.message}`
  if (typeof thrown === 'string') return thrown
  try {
    return JSON.stringify(thrown) ?? typeof thrown
  } catch {
    return typeof thrown
  }
}

/** Two mistakes are the same when they say the same and come from the same line. */
const nameOf = ({ message, stack }: Note) => [message, ...stack.split('\n').slice(0, 2)].join('\n')

/** Writes down what goes wrong on the page, in the owner's own database, so it can be found and fixed. */
export function errorNotes(version: string, place: () => string) {
  const seen = new Set<string>()
  let waiting: Note[] = []
  let store: Store | null = null

  const write = () => {
    // Before the rows are there, nothing can be saved.
    if (waiting.length === 0 || !store?.read().rows) return
    const notes = waiting
    waiting = []
    store.quietly((world) => notes.flatMap((note) => noteError(world, note)))
  }

  return {
    note: (thrown: unknown, details?: string): void => {
      const stack = details ?? (thrown instanceof Error ? thrown.stack : undefined) ?? ''
      const note: Note = { message: wordsFor(thrown), stack, place: place(), version }
      if (seen.size >= MOST || seen.has(nameOf(note))) return
      seen.add(nameOf(note))
      waiting.push(note)
      write()
    },
    writeTo: (next: Store): (() => void) => {
      store = next
      write()
      const stop = next.subscribe(write)
      return () => {
        stop()
        store = null
      }
    },
  }
}
