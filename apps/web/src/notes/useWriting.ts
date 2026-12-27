import { apply, noteName, same, saveNote, type Day, type Note, type NoteBody } from '@lifemaxxing/core'
import type { Node } from '@tiptap/pm/model'
import { useCallback, useEffect, useRef } from 'react'
import { usePlanner } from '../planner/usePlanner.ts'
import { EMPTY } from './text.ts'

/** Nobody has typed for so long: then it is kept. (ms) */
const REST = 700
/** Who types without a break does not wait longer than this. (ms) */
const LONGEST = 4000

interface Words {
  title?: string
  text?: Node
}

interface Writing {
  id: string
  note: Note | undefined
  /** The day that a new note is for. */
  day: Day | null
  /** Something else changed the note: Undo, another tab, another laptop. */
  show: (news: { title?: string; body?: NoteBody }) => void
}

/**
 * Keeps what is typed into a note, without a button: after a short rest, and at once when the note, the page or the tab
 * is left. Every time is a step that can be taken back.
 */
export function useWriting({ id, note, day, show }: Writing) {
  const planner = usePlanner()
  /** What was typed and is not kept yet. */
  const waiting = useRef<Words>({})
  /** The words the way they stand in the fields, or will when `waiting` is kept. */
  const seen = useRef<{ title: string; body: NoteBody }>(note ?? EMPTY)
  const timers = useRef<{ rest?: number; longest?: number }>({})

  const keep = useCallback(() => {
    clearTimeout(timers.current.rest)
    clearTimeout(timers.current.longest)
    timers.current = {}
    const { title, text } = waiting.current
    waiting.current = {}
    if (title === undefined && !text) return
    planner.act(
      (world) => {
        const changes = saveNote(world, { id, title, body: text?.toJSON() as NoteBody | undefined, day })
        const now = apply(world.rows, changes).notes.get(id)
        if (now && title !== undefined) seen.current = { ...seen.current, title: now.title }
        if (now && text) seen.current = { ...seen.current, body: now.body }
        return changes
      },
      (_, { rows }) => `${noteName(rows.notes.get(id) ?? EMPTY)} written`,
    )
  }, [planner, id, day])

  const write = (words: Words) => {
    waiting.current = { ...waiting.current, ...words }
    clearTimeout(timers.current.rest)
    timers.current.rest = window.setTimeout(keep, REST)
    timers.current.longest ??= window.setTimeout(keep, LONGEST)
  }

  const latest = useRef({ keep, show })
  useEffect(() => {
    latest.current = { keep, show }
  })
  useEffect(() => {
    const onHide = () => {
      if (document.hidden) latest.current.keep()
    }
    document.addEventListener('visibilitychange', onHide)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      latest.current.keep()
    }
  }, [])

  // Who types at the same moment wins: then the news are looked at when that is kept.
  useEffect(() => {
    if (!note || waiting.current.title !== undefined || waiting.current.text) return
    const { title, body } = note
    const news = { ...(title !== seen.current.title && { title }), ...(!same(body, seen.current.body) && { body }) }
    if (Object.keys(news).length === 0) return
    seen.current = { title, body }
    latest.current.show(news)
  }, [note])

  return { write, keep }
}
